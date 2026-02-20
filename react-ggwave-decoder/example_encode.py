#!/usr/bin/env python3
"""
Example: Encode an image to protocol v2 packets
"""

from encode_image_v2 import encode_image_to_packets_v2

def main():
    # Example 1: Basic usage
    print("=" * 60)
    print("EXAMPLE 1: Basic Image Encoding")
    print("=" * 60)
    
    packets = encode_image_to_packets_v2(
        in_path="test_image.jpg",  # Your input image
        img_id="A1",                # Session ID (keep it short!)
        max_payload_len=130,        # Max payload per packet
        max_frame_len=140,          # Max total packet length
        out_format="JPEG",          # JPEG, WEBP, or PNG
        resize_to=(64, 64),         # Resize to 64x64 for acoustic transmission
        quality=35                  # JPEG quality (lower = smaller)
    )
    
    print(f"Generated {len(packets)} packets for session 'A1'")
    print("\nFirst 3 packets:")
    for i, pkt in enumerate(packets[:3], 1):
        print(f"\nPacket {i} ({len(pkt)} chars):")
        print(pkt)
    
    # Save to file
    with open("packets_A1.txt", "w") as f:
        for pkt in packets:
            f.write(pkt + "\n")
    print(f"\n✅ All packets saved to: packets_A1.txt")
    
    # Example 2: Multiple images with different session IDs
    print("\n" + "=" * 60)
    print("EXAMPLE 2: Multiple Images (Different Sessions)")
    print("=" * 60)
    
    # Image 1
    packets_img1 = encode_image_to_packets_v2(
        in_path="photo1.jpg",
        img_id="IMG1",
        resize_to=(48, 48),
        quality=30
    )
    print(f"Session 'IMG1': {len(packets_img1)} packets")
    
    # Image 2
    packets_img2 = encode_image_to_packets_v2(
        in_path="photo2.jpg",
        img_id="IMG2",
        resize_to=(48, 48),
        quality=30
    )
    print(f"Session 'IMG2': {len(packets_img2)} packets")
    
    # You can now transmit these packets in any order!
    # The receiver will sort them by session ID
    
    # Example 3: High quality (more packets)
    print("\n" + "=" * 60)
    print("EXAMPLE 3: Higher Quality Image")
    print("=" * 60)
    
    packets_hq = encode_image_to_packets_v2(
        in_path="important.jpg",
        img_id="HQ",
        resize_to=(96, 96),  # Larger size
        quality=50           # Higher quality
    )
    print(f"Session 'HQ': {len(packets_hq)} packets (higher quality)")
    
    # Example 4: WebP format (better compression)
    print("\n" + "=" * 60)
    print("EXAMPLE 4: WebP Format (Better Compression)")
    print("=" * 60)
    
    packets_webp = encode_image_to_packets_v2(
        in_path="test_image.jpg",
        img_id="WP",
        out_format="WEBP",   # WebP usually compresses better
        resize_to=(64, 64),
        quality=35
    )
    print(f"Session 'WP': {len(packets_webp)} packets (WebP format)")
    
    print("\n" + "=" * 60)
    print("TIPS:")
    print("=" * 60)
    print("1. Keep img_id short (2-4 chars) to maximize payload space")
    print("2. Lower quality = fewer packets = faster transmission")
    print("3. Smaller resize = fewer packets")
    print("4. WebP usually gives better compression than JPEG")
    print("5. Each packet has CRC32 for corruption detection")
    print("6. Packets can be transmitted in any order")
    print("7. Multiple images can be in-flight simultaneously")

if __name__ == "__main__":
    main()

# Made with Bob
