import { useState, useEffect, useRef } from 'react'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { atomDark } from 'react-syntax-highlighter/dist/esm/styles/prism'
import './App.css'

function AppNew() {
  const [messages, setMessages] = useState([])
  const [isListening, setIsListening] = useState(false)
  const [status, setStatus] = useState('INITIALIZING...')
  
  const ggwaveRef = useRef(null)
  const instanceRef = useRef(null)
  const audioContextRef = useRef(null)
  const recorderRef = useRef(null)
  const mediaStreamRef = useRef(null)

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

  const parsePayload = (text) => {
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
    const newMessage = {
      id: Date.now(),
      text: text,
      payload: payload,
      timestamp: new Date().toLocaleTimeString(),
      date: new Date().toLocaleDateString()
    }
    
    // Direct state update - no functional form needed since we're not in a closure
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
        
        try {
          const res = ggwaveRef.current.decode(instanceRef.current, convertTypedArray(audioData, Int8Array))
          if (res && res.length > 0) {
            const decoded = new TextDecoder("utf-8").decode(res)
            console.log('✅ DECODED:', decoded)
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
