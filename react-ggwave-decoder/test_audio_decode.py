#!/usr/bin/env python3
"""
CLI Audio Decoder using ggwave
Tests the core decoding logic by listening to microphone input
"""

import pyaudio
import numpy as np
import ggwave
import sys
import time

# Audio configuration
SAMPLE_RATE = 48000
CHUNK_SIZE = 4096
CHANNELS = 1
FORMAT = pyaudio.paInt16

def main():
    print("=" * 60)
    print("GGWAVE CLI AUDIO DECODER")
    print("=" * 60)
    print(f"Sample Rate: {SAMPLE_RATE} Hz")
    print(f"Chunk Size: {CHUNK_SIZE}")
    print(f"Channels: {CHANNELS}")
    print("=" * 60)
    
    # Initialize ggwave
    print("\n[INIT] Initializing ggwave...")
    instance = ggwave.init()
    print("[OK] ggwave initialized successfully")
    
    # Initialize PyAudio
    print("\n[INIT] Initializing audio system...")
    p = pyaudio.PyAudio()
    
    # List available audio devices
    print("\n[INFO] Available audio input devices:")
    for i in range(p.get_device_count()):
        info = p.get_device_info_by_index(i)
        if info['maxInputChannels'] > 0:
            print(f"  [{i}] {info['name']} (Channels: {info['maxInputChannels']})")
    
    # Open audio stream
    print(f"\n[INIT] Opening audio stream...")
    try:
        stream = p.open(
            format=FORMAT,
            channels=CHANNELS,
            rate=SAMPLE_RATE,
            input=True,
            frames_per_buffer=CHUNK_SIZE
        )
        print("[OK] Audio stream opened successfully")
    except Exception as e:
        print(f"[ERROR] Failed to open audio stream: {e}")
        p.terminate()
        return
    
    print("\n" + "=" * 60)
    print("LISTENING FOR AUDIO TRANSMISSIONS...")
    print("Press Ctrl+C to stop")
    print("=" * 60 + "\n")
    
    message_count = 0
    chunk_count = 0
    last_status_time = time.time()
    
    try:
        while True:
            # Read audio data
            audio_data = stream.read(CHUNK_SIZE, exception_on_overflow=False)
            chunk_count += 1
            
            # Convert to numpy array
            audio_array = np.frombuffer(audio_data, dtype=np.int16)
            
            # Calculate audio level every 50 chunks (~4 seconds)
            if chunk_count % 50 == 0:
                rms = np.sqrt(np.mean(audio_array.astype(float)**2))
                db = 20 * np.log10(rms) if rms > 0 else -np.inf
                peak = np.max(np.abs(audio_array))
                elapsed = time.time() - last_status_time
                print(f"[STATUS] Audio Level: {db:.2f} dB | Peak: {peak} | Chunks: {chunk_count} | Time: {elapsed:.1f}s")
                last_status_time = time.time()
            
            # Decode with ggwave
            try:
                decoded = ggwave.decode(instance, audio_array.tobytes())
                
                if decoded:
                    message_count += 1
                    decoded_text = decoded.decode('utf-8', errors='replace')
                    
                    print("\n" + "=" * 60)
                    print(f"[MESSAGE #{message_count}] DECODED SUCCESSFULLY!")
                    print("=" * 60)
                    print(f"Length: {len(decoded_text)} characters")
                    print(f"Time: {time.strftime('%H:%M:%S')}")
                    print("-" * 60)
                    print(decoded_text)
                    print("=" * 60 + "\n")
                    
            except Exception as e:
                print(f"[ERROR] Decode error: {e}")
    
    except KeyboardInterrupt:
        print("\n\n[STOP] Stopping decoder...")
    
    finally:
        # Cleanup
        print("[CLEANUP] Closing audio stream...")
        stream.stop_stream()
        stream.close()
        p.terminate()
        print(f"[DONE] Total messages decoded: {message_count}")
        print(f"[DONE] Total chunks processed: {chunk_count}")

if __name__ == "__main__":
    main()

# Made with Bob
