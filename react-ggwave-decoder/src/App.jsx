import { useState, useEffect, useRef, useCallback } from 'react'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { atomDark } from 'react-syntax-highlighter/dist/esm/styles/prism'
import './App.css'

function App() {
  const [messages, setMessages] = useState([])
  const [isListening, setIsListening] = useState(false)
  const [status, setStatus] = useState('INITIALIZING SYSTEM...')
  const ggwaveRef = useRef(null)
  const instanceRef = useRef(null)
  const audioContextRef = useRef(null)
  const recorderRef = useRef(null)
  const mediaStreamRef = useRef(null)
  const imagePacketsRef = useRef({}) // Store image packets by session ID
  const corruptPacketsRef = useRef({}) // Track corrupt packets per session
  const addMessageRef = useRef(null) // Store latest addMessage function

  useEffect(() => {
    let mounted = true
    
    // Initialize ggwave when component mounts
    const initGGWave = async () => {
      try {
        // Dynamically import ggwave
        const ggwaveModule = await import('ggwave')
        const ggwave = await ggwaveModule.default()
        ggwaveRef.current = ggwave
        console.log('GGWave loaded successfully')
        setStatus('SYSTEM READY - STARTING...')
        
        // Auto-start listening after initialization
        if (mounted) {
          setTimeout(async () => {
            if (mounted && ggwaveRef.current && !isListening) {
              console.log('Auto-starting listening...')
              await startListening()
            }
          }, 500)
        }
      } catch (error) {
        console.error('Failed to load ggwave:', error)
        setStatus('ERROR: GGWAVE MODULE FAILED TO LOAD')
      }
    }
    initGGWave()

    return () => {
      mounted = false
      stopListening()
    }
  }, [])

  // Helper function to convert typed arrays
  const convertTypedArray = (src, type) => {
    const buffer = new ArrayBuffer(src.byteLength)
    new src.constructor(buffer).set(src)
    return new type(buffer)
  }

  // CRC32 calculation for ASCII string
  const crc32 = (str) => {
    let crc = 0xFFFFFFFF
    for (let i = 0; i < str.length; i++) {
      const byte = str.charCodeAt(i)
      crc = crc ^ byte
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1))
      }
    }
    return ((crc ^ 0xFFFFFFFF) >>> 0).toString(16).padStart(8, '0')
  }

  // Parse image packet v2 with CRC: IMG|<id>|<idx>/<total>|<crc32>|<payload>
  const parseImagePacketV2WithCRC = (text) => {
    const match = text.match(/^IMG\|([^|]+)\|(\d+)\/(\d+)\|([0-9a-fA-F]{8})\|(.*)$/)
    if (!match) return null
    
    const [, id, idx, total, crc, payload] = match
    
    // Validate CRC
    const calculatedCrc = crc32(payload)
    const isValid = calculatedCrc.toLowerCase() === crc.toLowerCase()
    
    return {
      id,
      index: parseInt(idx, 10),
      total: parseInt(total, 10),
      crc,
      payload,
      isValid,
      hasCRC: true
    }
  }

  // Parse image packet v2 without CRC: IMG|<id>|<idx>/<total>|<payload>
  const parseImagePacketV2NoCRC = (text) => {
    const match = text.match(/^IMG\|([^|]+)\|(\d+)\/(\d+)\|(.*)$/)
    if (!match) return null
    
    const [, id, idx, total, payload] = match
    
    return {
      id,
      index: parseInt(idx, 10),
      total: parseInt(total, 10),
      payload,
      isValid: true, // No CRC to validate
      hasCRC: false
    }
  }

  // Parse simple image packet: IMG|<idx>/<total>|<payload> (no session ID, no CRC)
  const parseImagePacketSimple = (text) => {
    const match = text.match(/^IMG\|(\d+)\/(\d+)\|(.*)$/)
    if (!match) return null
    
    return {
      id: 'default', // Use default session for packets without ID
      index: parseInt(match[1], 10),
      total: parseInt(match[2], 10),
      payload: match[3],
      isValid: true, // No CRC validation
      hasCRC: false,
      hasSessionId: false
    }
  }

  // Reconstruct image from collected packets (progressive)
  const reconstructImage = (packets, total, sessionId, isPartial = false) => {
    try {
      // Concatenate available payloads in order
      let base64String = ''
      const missing = []
      const corrupt = corruptPacketsRef.current[sessionId] || []
      
      for (let i = 1; i <= total; i++) {
        if (packets[i]) {
          base64String += packets[i]
        } else {
          missing.push(i)
        }
      }

      // If no data yet, return error
      if (base64String.length === 0) {
        return { error: 'No packet data available' }
      }

      // Convert base64 to data URL
      const dataUrl = `data:image/jpeg;base64,${base64String}`
      
      return {
        dataUrl,
        total,
        receivedCount: total - missing.length,
        missing: missing,
        corrupt: corrupt,
        isComplete: missing.length === 0,
        isPartial
      }
    } catch (error) {
      return { error: error.message }
    }
  }

  // Build NACK message for missing packets
  const buildNack = (sessionId, missing) => {
    const missingCsv = missing.join(',')
    return `NACK|${sessionId}|${missingCsv}`
  }

  // Detect payload type and parse
  const parsePayload = (text) => {
    // Check for NACK message
    if (text.startsWith('NACK|')) {
      const match = text.match(/^NACK\|([^|]+)\|(.*)$/)
      if (match) {
        const [, id, missingCsv] = match
        const missing = missingCsv.split(',').map(n => parseInt(n.trim(), 10))
        return { type: 'nack', id, missing }
      }
    }

    // Check for image packet v2 with CRC: IMG|<id>|<idx>/<total>|<crc>|<payload>
    const imagePacketV2CRC = parseImagePacketV2WithCRC(text)
    if (imagePacketV2CRC) {
      return { type: 'image_packet', ...imagePacketV2CRC, hasSessionId: true }
    }

    // Check for image packet v2 without CRC: IMG|<id>|<idx>/<total>|<payload>
    const imagePacketV2NoCRC = parseImagePacketV2NoCRC(text)
    if (imagePacketV2NoCRC) {
      return { type: 'image_packet', ...imagePacketV2NoCRC, hasSessionId: true }
    }

    // Check for simple image packet: IMG|<idx>/<total>|<payload> (no session, no CRC)
    const imagePacketSimple = parseImagePacketSimple(text)
    if (imagePacketSimple) {
      return { type: 'image_packet', ...imagePacketSimple }
    }

    // Check if it starts with "code "
    if (text.startsWith('code ')) {
      const codeContent = text.substring(5) // Remove "code " prefix
      return {
        type: 'code',
        content: codeContent,
        language: detectLanguage(codeContent)
      }
    }
    
    // Check for JSON
    if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
      try {
        JSON.parse(text)
        return { type: 'json', content: text }
      } catch (e) {
        // Not valid JSON, treat as text
      }
    }
    
    // Check for URL
    if (text.match(/^https?:\/\//)) {
      return { type: 'url', content: text }
    }
    
    // Default to text
    return { type: 'text', content: text }
  }

  // Simple language detection based on syntax
  const detectLanguage = (code) => {
    if (code.includes('function') || code.includes('const') || code.includes('let') || code.includes('=>')) {
      return 'javascript'
    }
    if (code.includes('def ') || code.includes('import ') || code.includes('print(')) {
      return 'python'
    }
    if (code.includes('#include') || code.includes('int main') || code.includes('std::')) {
      return 'cpp'
    }
    if (code.includes('public class') || code.includes('public static void')) {
      return 'java'
    }
    if (code.includes('<html') || code.includes('<div') || code.includes('</')) {
      return 'html'
    }
    if (code.includes('{') && code.includes('}') && (code.includes(':') || code.includes('.'))) {
      return 'css'
    }
    return 'javascript' // Default
  }

  const startListening = async () => {
    if (!ggwaveRef.current) {
      console.error('❌ GGWave not initialized')
      setStatus('ERROR: GGWAVE NOT INITIALIZED')
      return
    }

    try {
      console.log('🎤 Requesting audio permissions...')
      setStatus('REQUESTING AUDIO PERMISSIONS...')
      
      // Create audio context
      audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)({
        sampleRate: 48000
      })
      console.log('✅ Audio context created, sample rate:', audioContextRef.current.sampleRate)
      
      // Initialize ggwave instance
      const parameters = ggwaveRef.current.getDefaultParameters()
      parameters.sampleRateInp = audioContextRef.current.sampleRate
      parameters.sampleRateOut = audioContextRef.current.sampleRate
      instanceRef.current = ggwaveRef.current.init(parameters)
      console.log('✅ GGWave instance initialized with parameters:', parameters)
      
      // Request microphone access
      const constraints = {
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      }
      
      console.log('🎤 Requesting microphone with constraints:', constraints)
      const stream = await navigator.mediaDevices.getUserMedia(constraints)
      console.log('✅ Microphone access granted, stream:', stream)
      console.log('📊 Audio tracks:', stream.getAudioTracks().map(track => ({
        label: track.label,
        enabled: track.enabled,
        muted: track.muted,
        readyState: track.readyState
      })))
      
      const mediaStream = audioContextRef.current.createMediaStreamSource(stream)
      mediaStreamRef.current = mediaStream
      console.log('✅ Media stream source created')
      
      // Create script processor for audio processing
      const bufferSize = 4096 // Increased buffer size for better compatibility
      const numberOfInputChannels = 1
      const numberOfOutputChannels = 1
      
      recorderRef.current = audioContextRef.current.createScriptProcessor(
        bufferSize,
        numberOfInputChannels,
        numberOfOutputChannels
      )
      console.log('✅ Script processor created with buffer size:', bufferSize)
      
      let audioProcessCount = 0
      let lastLogTime = Date.now()
      let hasReceivedAudio = false
      
      // Process audio data
      recorderRef.current.onaudioprocess = (e) => {
        audioProcessCount++
        
        if (!hasReceivedAudio) {
          console.log('🎵 First audio callback received!')
          hasReceivedAudio = true
        }
        
        const source = e.inputBuffer
        const audioData = new Float32Array(source.getChannelData(0))
        
        // Log audio level every 50 callbacks (~4 seconds at 48kHz with 4096 buffer)
        if (audioProcessCount % 50 === 0) {
          const now = Date.now()
          const rms = Math.sqrt(audioData.reduce((sum, val) => sum + val * val, 0) / audioData.length)
          const db = rms > 0 ? 20 * Math.log10(rms) : -Infinity
          const peak = Math.max(...audioData.map(Math.abs))
          console.log(`🔊 Audio level: ${db.toFixed(2)} dB | Peak: ${peak.toFixed(4)} | Callbacks: ${audioProcessCount} | Time: ${((now - lastLogTime) / 1000).toFixed(1)}s`)
          lastLogTime = now
        }
        
        try {
          const res = ggwaveRef.current.decode(
            instanceRef.current,
            convertTypedArray(audioData, Int8Array)
          )
          
          if (res && res.length > 0) {
            const decodedText = new TextDecoder("utf-8").decode(res)
            console.log('✅ DECODED MESSAGE:', decodedText)
            addMessage(decodedText)
          }
        } catch (error) {
          console.error('❌ Decode error:', error)
        }
      }
      
      console.log('🔗 Connecting audio pipeline...')
      mediaStream.connect(recorderRef.current)
      recorderRef.current.connect(audioContextRef.current.destination)
      console.log('✅ Audio pipeline connected: Microphone → Processor → Destination')
      console.log('⏳ Waiting for audio callbacks...')
      
      setIsListening(true)
      setStatus('ACTIVE - MONITORING AUDIO SIGNALS')
      console.log('✅ Listening started successfully')
      
    } catch (error) {
      console.error('❌ Error accessing microphone:', error)
      setStatus('ERROR: MICROPHONE ACCESS DENIED')
    }
  }

  const stopListening = () => {
    if (recorderRef.current) {
      recorderRef.current.disconnect(audioContextRef.current.destination)
      recorderRef.current = null
    }
    
    if (mediaStreamRef.current) {
      mediaStreamRef.current.disconnect()
      mediaStreamRef.current = null
    }
    
    if (audioContextRef.current) {
      audioContextRef.current.close()
      audioContextRef.current = null
    }
    
    if (instanceRef.current && ggwaveRef.current) {
      ggwaveRef.current.free(instanceRef.current)
      instanceRef.current = null
    }
    
    setIsListening(false)
    setStatus('SYSTEM STANDBY')
  }

  const addMessage = useCallback((text) => {
    console.log('🔥 addMessage called with:', text)
    const payload = parsePayload(text)
    console.log('🔥 Parsed payload:', payload)
    
    // Handle NACK messages
    if (payload.type === 'nack') {
      const { id, missing } = payload
      setStatus(`NACK RECEIVED: ${id} - Missing packets: ${missing.join(', ')}`)
      
      const newMessage = {
        id: Date.now(),
        text: `NACK for ${id}: Missing packets ${missing.join(', ')}`,
        payload: { type: 'nack', id, missing },
        timestamp: new Date().toLocaleTimeString(),
        date: new Date().toLocaleDateString()
      }
      
      setMessages(prev => {
        console.log('🔥 Setting NACK message, prev length:', prev.length)
        return [newMessage, ...prev]
      })
      
      setTimeout(() => {
        setStatus(prev => prev.includes('NACK') ? 'ACTIVE - MONITORING AUDIO SIGNALS' : prev)
      }, 2000)
      
      return
    }
    
    // Handle image packets (all formats)
    if (payload.type === 'image_packet') {
      const { id, index, total, payload: base64Chunk, isValid, hasCRC, hasSessionId } = payload
      
      // Initialize session storage
      if (!imagePacketsRef.current[id]) {
        imagePacketsRef.current[id] = {}
        corruptPacketsRef.current[id] = []
      }
      
      // Handle corrupt packets (only if CRC is present)
      if (hasCRC && !isValid) {
        if (!corruptPacketsRef.current[id].includes(index)) {
          corruptPacketsRef.current[id].push(index)
        }
        setStatus(`⚠️ CORRUPT PACKET ${index}/${total} (CRC FAIL) - Session: ${id}`)
        
        setTimeout(() => {
          setStatus(prev => prev.includes('CORRUPT') ? 'ACTIVE - MONITORING AUDIO SIGNALS' : prev)
        }, 2000)
        
        return
      }
      
      // Store valid packet
      imagePacketsRef.current[id][index] = base64Chunk
      
      // Count received packets
      const receivedCount = Object.keys(imagePacketsRef.current[id]).length
      
      const crcStatus = hasCRC ? ' (CRC ✓)' : ''
      const sessionStatus = hasSessionId ? ` - Session: ${id}` : ''
      setStatus(`IMAGE PACKET ${receivedCount}/${total} RECEIVED${sessionStatus}${crcStatus}`)
      
      // Reconstruct image progressively with available packets
      const result = reconstructImage(imagePacketsRef.current[id], total, id, receivedCount < total)
      
      if (result.error) {
        setStatus(`IMAGE ERROR: ${result.error}`)
      } else {
        // Find existing message for this session or create new one
        setMessages(prev => {
          const existingIndex = prev.findIndex(msg =>
            msg.payload.type === 'image' && msg.payload.sessionId === id
          )
          
          const sessionText = hasSessionId ? ` - Session: ${id}` : ''
          const messageData = {
            id: existingIndex >= 0 ? prev[existingIndex].id : Date.now(),
            text: result.isComplete
              ? `Image complete (${total} packets)${sessionText}`
              : `Image loading... (${receivedCount}/${total} packets)${sessionText}`,
            payload: {
              type: 'image',
              dataUrl: result.dataUrl,
              packetCount: total,
              receivedCount: receivedCount,
              isComplete: result.isComplete,
              missing: result.missing,
              corrupt: result.corrupt,
              sessionId: id,
              hasSessionId: hasSessionId,
              hasCRC: hasCRC,
              version: hasSessionId ? 2 : 1
            },
            timestamp: new Date().toLocaleTimeString(),
            date: new Date().toLocaleDateString()
          }
          
          if (existingIndex >= 0) {
            // Update existing message
            const newMessages = [...prev]
            newMessages[existingIndex] = messageData
            return newMessages
          } else {
            // Add new message at the top
            return [messageData, ...prev]
          }
        })
        
        if (result.isComplete) {
          const completeStatus = hasSessionId ? ` - Session: ${id}` : ''
          setStatus(`IMAGE RECONSTRUCTION COMPLETE${completeStatus}`)
          // Clear the session after completion
          setTimeout(() => {
            delete imagePacketsRef.current[id]
            delete corruptPacketsRef.current[id]
          }, 1000)
        } else if (result.missing.length > 0) {
          // Log NACK for missing packets
          console.log('NACK:', buildNack(id, result.missing))
        }
      }
      
      // Reset status after 2 seconds
      setTimeout(() => {
        setStatus(prev => prev.includes('IMAGE') || prev.includes('PACKET') ? 'ACTIVE - MONITORING AUDIO SIGNALS' : prev)
      }, 2000)
      
      return
    }

    
    // Handle regular messages
    const newMessage = {
      id: Date.now(),
      text: text,
      payload: payload,
      timestamp: new Date().toLocaleTimeString(),
      date: new Date().toLocaleDateString()
    }
    
    setMessages(prev => {
      console.log('🔥 Setting regular message, prev length:', prev.length)
      return [newMessage, ...prev]
    })
    setStatus('TRANSMISSION RECEIVED')
    
    // Reset status after 2 seconds
    setTimeout(() => {
      setStatus(prev => prev === 'TRANSMISSION RECEIVED' ? 'ACTIVE - MONITORING AUDIO SIGNALS' : prev)
    }, 2000)
  }, []) // Empty deps since we use functional updates for all state

  // Update the ref whenever addMessage changes
  useEffect(() => {
    addMessageRef.current = addMessage
  }, [addMessage])

  const clearMessages = () => {
    setMessages([])
    setStatus(isListening ? 'ACTIVE - MONITORING AUDIO SIGNALS' : 'MESSAGE BUFFER CLEARED')
  }

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text)
    setStatus('COPIED TO CLIPBOARD')
    setTimeout(() => {
      if (isListening) {
        setStatus('ACTIVE - MONITORING AUDIO SIGNALS')
      } else {
        setStatus('SYSTEM STANDBY')
      }
    }, 1500)
  }

  const renderMessageContent = (message) => {
    const { payload } = message

    switch (payload.type) {
      case 'image':
        return (
          <div className="image-container">
            <div className="image-header">
              <span className="image-info">
                {payload.isComplete
                  ? `IMAGE COMPLETE (${payload.packetCount} PACKETS) - v${payload.version || 1}`
                  : `LOADING... (${payload.receivedCount}/${payload.packetCount} PACKETS) - v${payload.version || 1}`}
              </span>
              {payload.isComplete && (
                <button
                  className="image-download-btn"
                  onClick={() => {
                    const link = document.createElement('a')
                    link.href = payload.dataUrl
                    link.download = `acoustic-image-${payload.sessionId}-${Date.now()}.jpg`
                    link.click()
                  }}
                >
                  DOWNLOAD
                </button>
              )}
            </div>
            {!payload.isComplete && (
              <div className="image-progress">
                {payload.missing && payload.missing.length > 0 && (
                  <div className="missing-packets">
                    Missing packets: {payload.missing.join(', ')}
                  </div>
                )}
                {payload.corrupt && payload.corrupt.length > 0 && (
                  <div className="corrupt-packets" style={{ color: '#ff6b6b', marginTop: '5px' }}>
                    Corrupt packets (CRC fail): {payload.corrupt.join(', ')}
                  </div>
                )}
                {payload.version === 2 && (payload.missing?.length > 0 || payload.corrupt?.length > 0) && (
                  <div className="nack-message" style={{ marginTop: '10px', fontFamily: 'monospace', fontSize: '12px' }}>
                    NACK: {buildNack(payload.sessionId, [...(payload.missing || []), ...(payload.corrupt || [])])}
                  </div>
                )}
              </div>
            )}
            <div className="image-display">
              <img
                src={payload.dataUrl}
                alt="Received via acoustic transmission"
                className={`received-image ${!payload.isComplete ? 'partial-image' : ''}`}
                style={!payload.isComplete ? { opacity: 0.7, filter: 'blur(1px)' } : {}}
              />
            </div>
          </div>
        )

      case 'nack':
        return (
          <div className="nack-container" style={{
            padding: '15px',
            background: '#1a1a1a',
            border: '1px solid #ff6b6b',
            borderRadius: '4px',
            fontFamily: 'monospace'
          }}>
            <div style={{ color: '#ff6b6b', marginBottom: '10px', fontWeight: 'bold' }}>
              ⚠️ NACK REQUEST
            </div>
            <div style={{ color: '#888' }}>
              Session ID: <span style={{ color: '#fff' }}>{payload.id}</span>
            </div>
            <div style={{ color: '#888' }}>
              Missing packets: <span style={{ color: '#ff6b6b' }}>{payload.missing.join(', ')}</span>
            </div>
          </div>
        )

      case 'code':
        return (
          <div className="code-container">
            <div className="code-header">
              <span className="code-language">{payload.language.toUpperCase()}</span>
              <button
                className="code-copy-btn"
                onClick={() => copyToClipboard(payload.content)}
              >
                COPY
              </button>
            </div>
            <SyntaxHighlighter
              language={payload.language}
              style={atomDark}
              customStyle={{
                margin: 0,
                padding: '15px',
                background: '#0A0A0A',
                border: '1px solid #2A2A2A',
                fontSize: '14px',
                fontFamily: "'Space Mono', monospace"
              }}
            >
              {payload.content}
            </SyntaxHighlighter>
          </div>
        )

      case 'json':
        return (
          <div className="json-container">
            <div className="code-header">
              <span className="code-language">JSON</span>
              <button
                className="code-copy-btn"
                onClick={() => copyToClipboard(payload.content)}
              >
                COPY
              </button>
            </div>
            <SyntaxHighlighter
              language="json"
              style={atomDark}
              customStyle={{
                margin: 0,
                padding: '15px',
                background: '#0A0A0A',
                border: '1px solid #2A2A2A',
                fontSize: '14px',
                fontFamily: "'Space Mono', monospace"
              }}
            >
              {JSON.stringify(JSON.parse(payload.content), null, 2)}
            </SyntaxHighlighter>
          </div>
        )

      case 'url':
        return (
          <div className="url-container">
            <a
              href={payload.content}
              target="_blank"
              rel="noopener noreferrer"
              className="url-link"
            >
              {payload.content}
            </a>
            <button
              className="url-copy-btn"
              onClick={() => copyToClipboard(payload.content)}
            >
              COPY
            </button>
          </div>
        )

      case 'text':
      default:
        return (
          <div className="message-content">
            {payload.content}
          </div>
        )
    }
  }

  return (
    <div className="app">
      <header className="header">
        <h1>HELL YEAH</h1>
        <p className="subtitle">AUDIO LINK</p>
      </header>

      <div className="controls">
        <button
          className={`btn ${isListening ? 'btn-stop' : 'btn-start'}`}
          onClick={isListening ? stopListening : startListening}
          disabled={!ggwaveRef.current}
        >
          {isListening ? '⏹ TERMINATE' : '▶ ENGAGE'}
        </button>
      </div>

      <div className="status-bar">
        <div className={`status-indicator ${isListening ? 'active' : ''}`}></div>
        <span className="status-text">{status}</span>
      </div>

      <div className="messages-container">
        <div className="messages-header">
          <h2>TRANSMISSION LOG [{messages.length}]</h2>
        </div>
        
        <div className="messages-list">
          {messages.length === 0 ? (
            <div className="empty-state">
              <p>NO TRANSMISSIONS DETECTED</p>
              <p className="empty-hint">AWAITING AUDIO SIGNAL INPUT</p>
              <p className="empty-hint">SUPPORTED: TEXT | CODE | JSON | URL | IMAGE</p>
            </div>
          ) : (
            messages.map(message => (
              <div key={message.id} className="message-card">
                <div className="message-header">
                  <span className="message-time">{message.timestamp}</span>
                  <span className="message-type">[{message.payload.type.toUpperCase()}]</span>
                  <span className="message-date">{message.date}</span>
                </div>
                {renderMessageContent(message)}
              </div>
            ))
          )}
        </div>
      </div>

      <footer className="footer">
        <p className="footer-hint">
          SEND IMAGE v2: USE PROTOCOL "IMG|id|idx/total|crc32|base64" | CRC VALIDATION + SESSION SUPPORT
        </p>
        <p className="footer-hint">
          LEGACY v1: "IMG|idx/total|base64" | BACKWARD COMPATIBLE
        </p>
      </footer>
    </div>
  )
}

export default App

// Made with Bob
