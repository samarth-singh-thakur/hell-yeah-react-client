#!/bin/bash
# Serve the test decoder page

echo "============================================================"
echo "Starting local server for test-decoder.html"
echo "============================================================"
echo ""
echo "Open in browser: http://localhost:8080/test-decoder.html"
echo ""
echo "Press Ctrl+C to stop"
echo "============================================================"
echo ""

python3 -m http.server 8080

# Made with Bob
