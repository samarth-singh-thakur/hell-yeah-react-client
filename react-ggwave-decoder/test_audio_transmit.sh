#!/bin/bash
# Transmit audio using ggwave save-audio-cli
# This will generate and play audio for testing

MESSAGE="${1:-Hello from ggwave!}"

echo "============================================================"
echo "GGWAVE AUDIO TRANSMITTER"
echo "============================================================"
echo "Message: $MESSAGE"
echo "Using: ../build/bin/ggwave-to-file"
echo "============================================================"
echo ""

# Generate audio file
echo "🎵 Generating audio waveform..."
echo "$MESSAGE" | ../build/bin/ggwave-to-file -o /tmp/ggwave_test.wav -p 1 -v 50

if [ $? -eq 0 ]; then
    echo "✅ Audio file generated: /tmp/ggwave_test.wav"
    echo ""
    echo "🔊 Playing audio..."
    
    # Play the audio file (macOS)
    afplay /tmp/ggwave_test.wav
    
    echo "✅ Audio transmission complete!"
    echo ""
    echo "Check your React app or CLI decoder for the message."
else
    echo "❌ Failed to generate audio"
fi

echo "============================================================"

# Made with Bob
