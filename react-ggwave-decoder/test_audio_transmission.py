#!/usr/bin/env python3
"""
Generate and play a test audio transmission using ggwave
"""

import sys
import subprocess

def test_simple_text():
    """Test with simple text message"""
    message = "Hello from ggwave!"
    print(f"🎵 Generating audio for: '{message}'")
    print("=" * 60)
    
    try:
        # Use ggwave-cli to generate and play audio
        # Install with: brew install ggwave (macOS) or build from source
        result = subprocess.run(
            ['ggwave', '-m', '1', '-p', message],
            capture_output=True,
            text=True
        )
        
        if result.returncode == 0:
            print("✅ Audio played successfully!")
            print("Check your React app - you should see the message in transmission logs")
        else:
            print(f"❌ Error: {result.stderr}")
            print("\nTrying alternative method...")
            test_with_python_ggwave(message)
            
    except FileNotFoundError:
        print("❌ ggwave-cli not found")
        print("\nTrying Python ggwave library...")
        test_with_python_ggwave(message)

def test_with_python_ggwave(message):
    """Test using Python ggwave library"""
    try:
        import ggwave
        import pyaudio
        import numpy as np
        
        print(f"🎵 Using Python ggwave library")
        
        # Generate waveform
        waveform = ggwave.encode(
            message,
            protocolId=1,  # Normal protocol
            volume=50
        )
        
        # Convert to numpy array
        audio_data = np.frombuffer(waveform, dtype=np.float32)
        
        # Play audio
        p = pyaudio.PyAudio()
        stream = p.open(
            format=pyaudio.paFloat32,
            channels=1,
            rate=48000,
            output=True
        )
        
        print("🔊 Playing audio...")
        stream.write(audio_data.tobytes())
        
        stream.stop_stream()
        stream.close()
        p.terminate()
        
        print("✅ Audio played successfully!")
        print("Check your React app - you should see the message in transmission logs")
        
    except ImportError as e:
        print(f"❌ Missing dependency: {e}")
        print("\nTo install:")
        print("  pip install ggwave-py pyaudio")
        print("\nOr use ggwave-cli:")
        print("  brew install ggwave  # macOS")
        print("  # Or build from source: https://github.com/ggerganov/ggwave")

def test_json():
    """Test with JSON data"""
    message = '{"test": "data", "value": 123}'
    print(f"\n🎵 Testing JSON: {message}")
    test_simple_text_direct(message)

def test_code():
    """Test with code snippet"""
    message = 'code function hello() { return "world"; }'
    print(f"\n🎵 Testing code: {message}")
    test_simple_text_direct(message)

def test_simple_text_direct(message):
    """Direct test without subprocess"""
    try:
        import ggwave
        import pyaudio
        import numpy as np
        
        waveform = ggwave.encode(message, protocolId=1, volume=50)
        audio_data = np.frombuffer(waveform, dtype=np.float32)
        
        p = pyaudio.PyAudio()
        stream = p.open(format=pyaudio.paFloat32, channels=1, rate=48000, output=True)
        stream.write(audio_data.tobytes())
        stream.stop_stream()
        stream.close()
        p.terminate()
        
        print("✅ Played successfully")
    except Exception as e:
        print(f"❌ Error: {e}")

if __name__ == "__main__":
    print("=" * 60)
    print("GGWAVE AUDIO TRANSMISSION TEST")
    print("=" * 60)
    print("\n📱 Make sure your React app is running and listening!")
    print("🎧 Turn up your speaker volume")
    print("🎤 Make sure microphone permissions are granted\n")
    
    input("Press Enter to start test transmission...")
    
    # Test 1: Simple text
    test_simple_text()
    
    # Uncomment to test other types:
    # test_json()
    # test_code()
    
    print("\n" + "=" * 60)
    print("Test complete! Check your React app console and transmission logs.")
    print("=" * 60)

# Made with Bob
