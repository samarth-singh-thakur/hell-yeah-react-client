# GGWave Audio Decoder - React Application

A React-based web application that decodes data transmitted through sound waves using the GGWave library, with support for multi-packet image transmission protocol v2.

## Features

- 🎵 Real-time audio decoding from microphone input
- 📝 Display decoded messages with timestamps
- 🖼️ **Multi-packet image protocol v2** with CRC32 validation
- 🔄 Multiple images in-flight with session IDs
- ✅ Automatic corruption detection and NACK support
- 🗑️ Clear messages functionality
- 🎨 Beautiful gradient UI with animations
- 📱 Responsive design for mobile and desktop

## Installation

1. Navigate to the project directory:
```bash
cd react-ggwave-decoder
```

2. Install dependencies (already done):
```bash
npm install
```

## Running the Application

Start the development server:
```bash
npm run dev
```

The application will open automatically in your browser at `http://localhost:3000`

## Usage

1. Click **"Start Listening"** to begin capturing audio from your microphone
2. The app will decode any GGWave-encoded audio signals
3. Decoded messages will appear in the message list with timestamps
4. Click **"Clear Messages"** to remove all received messages
5. Click **"Stop Listening"** to stop audio capture

## How It Works

The application:
1. Requests microphone access from the browser
2. Creates an audio context to process incoming audio
3. Uses the GGWave library to decode audio signals into text
4. Displays decoded messages in a scrollable list
5. Each message shows the time and date it was received

## Technologies Used

- **React** - UI framework
- **Vite** - Build tool and dev server
- **GGWave** - Audio encoding/decoding library
- **Web Audio API** - Browser audio processing

## Browser Compatibility

Requires a modern browser with support for:
- Web Audio API
- getUserMedia API (for microphone access)
- ES6+ JavaScript features

## Notes

- You must grant microphone permissions for the app to work
- The app works best in a quiet environment
- GGWave signals should be played at a reasonable volume

## Building for Production

```bash
npm run build
```

The built files will be in the `dist` directory.

## Preview Production Build

```bash
npm run preview
```

---

## 🖼️ Multi-Packet Image Protocol v2

### Overview

The protocol v2 enables robust image transmission over acoustic links with:
- **CRC32 validation** for corruption detection
- **Session IDs** for multiple images in-flight
- **NACK support** for requesting retransmission
- **Backward compatibility** with v1 protocol

### Protocol Format

**Packet Structure:**
```
IMG|<id>|<idx>/<total>|<crc32>|<payload>
```

**Fields:**
- `IMG` - Packet type identifier
- `<id>` - Session/image ID (ASCII, no `|`, e.g., `A1`, `IMG42`)
- `<idx>` - 1-based chunk index
- `<total>` - Total chunks (constant for all packets in session)
- `<crc32>` - 8 hex chars (CRC32 of payload ASCII bytes)
- `<payload>` - Base64 chunk (≤ 130 chars)

**Constraints:**
- Payload length: ≤ 130 characters
- Total packet length: ≤ 140 characters
- CRC computed on Base64 payload text (before decode)

**NACK Format (optional):**
```
NACK|<id>|<missing_csv>
```
Example: `NACK|A1|3,7,9`

### Python Setup

Install dependencies:
```bash
pip install -r requirements.txt
```

### Encoding Images

**Command Line:**
```bash
python encode_image_v2.py <input_image> <image_id> [quality]
```

Example:
```bash
python encode_image_v2.py photo.jpg A1 35
```

**Python API:**
```python
from encode_image_v2 import encode_image_to_packets_v2

packets = encode_image_to_packets_v2(
    in_path="input.png",
    img_id="A1",
    max_payload_len=130,
    max_frame_len=140,
    out_format="JPEG",      # JPEG, WEBP, or PNG
    resize_to=(64, 64),     # Resize for acoustic transmission
    quality=35              # JPEG/WEBP quality (lower = smaller)
)

# Transmit each packet acoustically (2-3 seconds apart)
for pkt in packets:
    print(pkt)
```

### Decoding Images

**Command Line:**
```bash
python decode_image_v2.py <packets_file> <image_id> [output_file]
```

Example:
```bash
python decode_image_v2.py packets_A1.txt A1 recovered.jpg
```

**Python API:**
```python
from decode_image_v2 import decode_packets_to_bytes_v2, write_image_bytes, build_nack

# Read packets from file or acoustic receiver
with open("packets_A1.txt", "r") as f:
    packets = f.readlines()

# Decode packets
data, missing = decode_packets_to_bytes_v2(packets, img_id="A1")

if missing:
    # Request retransmission
    print(build_nack("A1", missing))
else:
    # Save reconstructed image
    write_image_bytes(data, "recovered.jpg")
    print("Image saved!")
```

### React App Features

The React app automatically:
- ✅ Validates CRC32 for each packet
- ✅ Tracks multiple image sessions simultaneously
- ✅ Shows progressive image reconstruction
- ✅ Displays missing and corrupt packet information
- ✅ Generates NACK messages for retransmission
- ✅ Supports both v2 (with CRC) and v1 (legacy) protocols

### Protocol Advantages

1. **Corruption Detection**: CRC32 catches transmission errors
2. **Multiple Images**: Session IDs allow concurrent transmissions
3. **Order Independent**: Packets can arrive in any order
4. **Progressive Display**: Shows partial images as packets arrive
5. **Retransmission**: NACK messages request missing packets
6. **Backward Compatible**: Still supports v1 protocol

### Tips for Best Results

1. **Keep session IDs short** (2-4 chars) to maximize payload space
2. **Lower quality** = fewer packets = faster transmission
3. **Smaller images** (48x48 or 64x64) work best for acoustic links
4. **WebP format** usually gives better compression than JPEG
5. **Wait 2-3 seconds** between packets for reliable transmission
6. **Quiet environment** improves acoustic transmission reliability

### Example Workflow

**Sender (Python):**
```bash
# Encode image
python encode_image_v2.py photo.jpg A1 35

# Transmit packets acoustically using ggwave
# (Use waver.ggerganov.com or similar tool)
```

**Receiver (React App):**
1. Click "▶ ENGAGE" to start listening
2. Packets are received and validated automatically
3. Image reconstructs progressively
4. Download complete image when all packets arrive
5. If packets are missing, NACK message is shown

### Examples

See `example_encode.py` and `example_decode.py` for detailed usage examples including:
- Basic encoding/decoding
- Multiple images in-flight
- Handling missing packets
- CRC validation
- Out-of-order packet handling
- Progressive decoding