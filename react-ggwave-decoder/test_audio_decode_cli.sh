#!/bin/bash
# CLI Audio Decoder using ggwave listen-audio-cli
# Tests the core decoding logic by listening to microphone input

echo "============================================================"
echo "GGWAVE CLI AUDIO DECODER"
echo "============================================================"
echo "Using: ../build/bin/listen-audio-cli"
echo "============================================================"
echo ""
echo "LISTENING FOR AUDIO TRANSMISSIONS..."
echo "Press Ctrl+C to stop"
echo "============================================================"
echo ""

# Run listen-audio-cli to receive audio transmissions
../build/bin/listen-audio-cli

echo ""
echo "============================================================"
echo "Decoder stopped"
echo "============================================================"

# Made with Bob
