import { useState, useEffect, useRef } from 'react'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { atomDark } from 'react-syntax-highlighter/dist/esm/styles/prism'
import './App.css'

function AppNew() {
  const [messages, setMessages] = useState([])
  const [isListening, setIsListening] = useState(false)
  const [status, setStatus] = useState('INITIALIZING...')
  const [flashGreen, setFlashGreen] = useState(false)
  const [receivingData, setReceivingData] = useState(false)
  
  const ggwaveRef = useRef(null)
  const instanceRef = useRef(null)
  const audioContextRef = useRef(null)
  const recorderRef = useRef(null)
  const mediaStreamRef = useRef(null)
  const imagePacketsRef = useRef({}) // Store image packets by session ID
  const corruptPacketsRef = useRef({}) // Track corrupt packets per session
  const receivingTimeoutRef = useRef(null)
  const isReceivingRef = useRef(false)

  // Initialize ggwave on mount
  useEffect(() => {
    const init = async () => {
      try {
        console.log('Loading ggwave...')
        const ggwaveModule = await import('ggwave')
        ggwaveRef.current = await ggwaveModule.default()
        console.log('✅ GGWave loaded')
        setStatus('READY - Click ENGAGE to start')
      } catch (error) {
        console.error('Failed to load ggwave:', error)
        setStatus('ERROR: Failed to load ggwave')
      }
    }
    init()
  }, [])

  const convertTypedArray = (src, type) => {
    const buffer = new ArrayBuffer(src.byteLength)
    new src.constructor(buffer).set(src)
    return new type(buffer)
  }

  const detectLanguage = (code) => {
    if (code.includes('function') || code.includes('const') || code.includes('=>')) return 'javascript'
    if (code.includes('def ') || code.includes('import ')) return 'python'
    if (code.includes('#include') || code.includes('int main')) return 'cpp'
    if (code.includes('public class')) return 'java'
    if (code.includes('<html') || code.includes('<div')) return 'html'
    return 'javascript'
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
      isValid: true,
      hasCRC: false
    }
  }

  // Parse simple image packet: IMG|<idx>/<total>|<payload>
  const parseImagePacketSimple = (text) => {
    const match = text.match(/^IMG\|(\d+)\/(\d+)\|(.*)$/)
    if (!match) return null
    
    return {
      id: 'default',
      index: parseInt(match[1], 10),
      total: parseInt(match[2], 10),
      payload: match[3],
      isValid: true,
      hasCRC: false,
      hasSessionId: false
    }
  }

  // Reconstruct image from collected packets
  const reconstructImage = (packets, total, sessionId) => {
    try {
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

      if (base64String.length === 0) {
        return { error: 'No packet data available' }
      }

      const dataUrl = `data:image/jpeg;base64,${base64String}`
      
      return {
        dataUrl,
        total,
        receivedCount: total - missing.length,
        missing: missing,
        corrupt: corrupt,
        isComplete: missing.length === 0
      }
    } catch (error) {
      return { error: error.message }
    }
  }

  const parsePayload = (text) => {
    // Check for image packet v2 with CRC
    const imagePacketV2CRC = parseImagePacketV2WithCRC(text)
    if (imagePacketV2CRC) {
      return { type: 'image_packet', ...imagePacketV2CRC, hasSessionId: true }
    }

    // Check for image packet v2 without CRC
    const imagePacketV2NoCRC = parseImagePacketV2NoCRC(text)
    if (imagePacketV2NoCRC) {
      return { type: 'image_packet', ...imagePacketV2NoCRC, hasSessionId: true }
    }

    // Check for simple image packet
    const imagePacketSimple = parseImagePacketSimple(text)
    if (imagePacketSimple) {
      return { type: 'image_packet', ...imagePacketSimple }
    }

    // Check for code
    if (text.startsWith('code ')) {
      const codeContent = text.substring(5)
      return { type: 'code', content: codeContent, language: detectLanguage(codeContent) }
    }
    
    // Check for JSON
    if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
      try {
        JSON.parse(text)
        return { type: 'json', content: text }
      } catch (e) {
        // Not valid JSON
      }
    }
    
    // Check for URL
    if (text.match(/^https?:\/\//)) {
      return { type: 'url', content: text }
    }
    
    // Default to text
    return { type: 'text', content: text }
  }

  const handleMessage = (text) => {
    console.log('📨 Message received:', text)
    
    const payload = parsePayload(text)
    
    // Handle image packets
    if (payload.type === 'image_packet') {
      const { id, index, total, payload: base64Chunk, isValid, hasCRC, hasSessionId } = payload
      
      // Initialize session storage
      if (!imagePacketsRef.current[id]) {
        imagePacketsRef.current[id] = {}
        corruptPacketsRef.current[id] = []
      }
      
      // Handle corrupt packets
      if (hasCRC && !isValid) {
        if (!corruptPacketsRef.current[id].includes(index)) {
          corruptPacketsRef.current[id].push(index)
        }
        setStatus(`⚠️ CORRUPT PACKET ${index}/${total} (CRC FAIL)`)
        setTimeout(() => setStatus('ACTIVE - MONITORING AUDIO SIGNALS'), 2000)
        return
      }
      
      // Store valid packet
      imagePacketsRef.current[id][index] = base64Chunk
      
      const receivedCount = Object.keys(imagePacketsRef.current[id]).length
      setStatus(`IMAGE PACKET ${receivedCount}/${total} RECEIVED`)
      
      // Reconstruct image
      const result = reconstructImage(imagePacketsRef.current[id], total, id)
      
      if (!result.error) {
        setMessages(prev => {
          const existingIndex = prev.findIndex(msg =>
            msg.payload.type === 'image' && msg.payload.sessionId === id
          )
          
          const messageData = {
            id: existingIndex >= 0 ? prev[existingIndex].id : Date.now(),
            text: result.isComplete
              ? `Image complete (${total} packets)`
              : `Image loading... (${receivedCount}/${total} packets)`,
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
              hasCRC: hasCRC
            },
            timestamp: new Date().toLocaleTimeString(),
            date: new Date().toLocaleDateString()
          }
          
          if (existingIndex >= 0) {
            const newMessages = [...prev]
            newMessages[existingIndex] = messageData
            return newMessages
          } else {
            return [messageData, ...prev]
          }
        })
        
        if (result.isComplete) {
          setStatus('IMAGE RECONSTRUCTION COMPLETE')
          setTimeout(() => {
            delete imagePacketsRef.current[id]
            delete corruptPacketsRef.current[id]
          }, 1000)
        }
      }
      
      setTimeout(() => setStatus('ACTIVE - MONITORING AUDIO SIGNALS'), 2000)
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
      console.log('Adding message, current count:', prev.length)
      return [newMessage, ...prev]
    })
    
    setStatus('TRANSMISSION RECEIVED')
    setTimeout(() => setStatus('ACTIVE - MONITORING AUDIO SIGNALS'), 2000)
  }

  const startListening = async () => {
    if (!ggwaveRef.current) {
      console.error('GGWave not initialized')
      return
    }

    try {
      console.log('🎤 Starting...')
      setStatus('REQUESTING MICROPHONE...')
      
      audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 48000 })
      console.log('Audio context created:', audioContextRef.current.sampleRate)
      
      const parameters = ggwaveRef.current.getDefaultParameters()
      parameters.sampleRateInp = audioContextRef.current.sampleRate
      parameters.sampleRateOut = audioContextRef.current.sampleRate
      instanceRef.current = ggwaveRef.current.init(parameters)
      console.log('GGWave instance initialized')
      
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      })
      console.log('Microphone granted')
      
      mediaStreamRef.current = audioContextRef.current.createMediaStreamSource(stream)
      recorderRef.current = audioContextRef.current.createScriptProcessor(4096, 1, 1)
      
      let callbacks = 0
      recorderRef.current.onaudioprocess = (e) => {
        callbacks++
        if (callbacks === 1) console.log('🎵 First audio callback!')
        
        const audioData = new Float32Array(e.inputBuffer.getChannelData(0))
        
        // Detect audio signal level to show transmission alert early
        let sum = 0
        for (let i = 0; i < audioData.length; i++) {
          sum += Math.abs(audioData[i])
        }
        const avgLevel = sum / audioData.length
        
        // If significant audio detected, show receiving indicator immediately
        if (avgLevel > 0.005) {
          if (!isReceivingRef.current) {
            isReceivingRef.current = true
            setReceivingData(true)
            console.log('🎵 Audio signal detected - showing transmission alert')
          }
          // Clear any existing timeout
          if (receivingTimeoutRef.current) {
            clearTimeout(receivingTimeoutRef.current)
          }
          // Set timeout to hide indicator after audio stops
          receivingTimeoutRef.current = setTimeout(() => {
            isReceivingRef.current = false
            setReceivingData(false)
            console.log('🔇 Audio signal ended - hiding transmission alert')
          }, 400)
        }
        
        try {
          const res = ggwaveRef.current.decode(instanceRef.current, convertTypedArray(audioData, Int8Array))
          if (res && res.length > 0) {
            const decoded = new TextDecoder("utf-8").decode(res)
            console.log('✅ DECODED:', decoded)
            
            // Trigger green flash on successful decode
            setFlashGreen(true)
            setTimeout(() => {
              setFlashGreen(false)
            }, 300)
            
            handleMessage(decoded)
          }
        } catch (error) {
          console.error('Decode error:', error)
        }
      }
      
      mediaStreamRef.current.connect(recorderRef.current)
      recorderRef.current.connect(audioContextRef.current.destination)
      
      setIsListening(true)
      setStatus('ACTIVE - MONITORING AUDIO SIGNALS')
      console.log('✅ Listening started')
      
    } catch (error) {
      console.error('Error:', error)
      setStatus('ERROR: ' + error.message)
    }
  }

  const stopListening = () => {
    if (recorderRef.current) {
      recorderRef.current.disconnect()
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

  const renderMessageContent = (message) => {
    const { payload } = message

    switch (payload.type) {
      case 'image':
        return (
          <div className="image-container">
            <div className="image-header">
              <span className="image-info">
                {payload.isComplete
                  ? `IMAGE COMPLETE (${payload.packetCount} PACKETS)`
                  : `LOADING... (${payload.receivedCount}/${payload.packetCount} PACKETS)`}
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
            {!payload.isComplete && payload.missing && payload.missing.length > 0 && (
              <div className="image-progress">
                <div className="missing-packets">
                  Missing packets: {payload.missing.join(', ')}
                </div>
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

      case 'code':
        return (
          <div className="code-container">
            <div className="code-header">
              <span className="code-language">{payload.language.toUpperCase()}</span>
              <button className="code-copy-btn" onClick={() => navigator.clipboard.writeText(payload.content)}>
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
              <button className="code-copy-btn" onClick={() => navigator.clipboard.writeText(payload.content)}>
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
            <a href={payload.content} target="_blank" rel="noopener noreferrer" className="url-link">
              {payload.content}
            </a>
            <button className="url-copy-btn" onClick={() => navigator.clipboard.writeText(payload.content)}>
              COPY
            </button>
          </div>
        )

      case 'text':
      default:
        return <div className="message-content">{payload.content}</div>
    }
  }

  return (
    <div className={`app ${receivingData ? 'receiving-data' : ''}`}>
      {flashGreen && <div className="green-flash-overlay" />}
      {receivingData && (
        <div className="transmission-alert">
          <div className="transmission-text">INCOMING TRANSMISSION</div>
          <div className="waveform">
            <div className="wave-bar"></div>
            <div className="wave-bar"></div>
            <div className="wave-bar"></div>
            <div className="wave-bar"></div>
            <div className="wave-bar"></div>
            <div className="wave-bar"></div>
            <div className="wave-bar"></div>
            <div className="wave-bar"></div>
            <div className="wave-bar"></div>
            <div className="wave-bar"></div>
          </div>
        </div>
      )}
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
              <p className="empty-hint">SUPPORTED: TEXT | CODE | JSON | URL</p>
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
          SEND CODE: PREFIX WITH "code " | EXAMPLE: "code function hello() {'{'}return 'world'{'}'}"
        </p>
      </footer>
    </div>
  )
}

export default AppNew

// Made with Bob
