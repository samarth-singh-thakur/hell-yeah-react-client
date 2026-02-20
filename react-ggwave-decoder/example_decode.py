#!/usr/bin/env python3
"""
Example: Decode protocol v2 packets and reconstruct image
"""

from decode_image_v2 import decode_packets_to_bytes_v2, write_image_bytes, build_nack

def main():
    # Example 1: Decode from file (all packets received)
    print("=" * 60)
    print("EXAMPLE 1: Complete Packet Set")
    print("=" * 60)
    
    # Read packets from file
    with open("packets_A1.txt", "r") as f:
        packets = f.readlines()
    
    print(f"Read {len(packets)} packets from file")
    
    # Decode for session 'A1'
    data, missing = decode_packets_to_bytes_v2(packets, img_id="A1")
    
    if missing:
        print(f"⚠️  Missing packets: {missing}")
        print(f"NACK: {build_nack('A1', missing)}")
    else:
        write_image_bytes(data, "recovered_A1.jpg")
        print(f"✅ Image reconstructed successfully!")
        print(f"   Saved to: recovered_A1.jpg")
        print(f"   Size: {len(data)} bytes")
    
    # Example 2: Simulate missing packets
    print("\n" + "=" * 60)
    print("EXAMPLE 2: Missing Packets (Incomplete)")
    print("=" * 60)
    
    # Remove some packets to simulate packet loss
    incomplete_packets = packets[:-3]  # Remove last 3 packets
    
    data, missing = decode_packets_to_bytes_v2(incomplete_packets, img_id="A1")
    
    if missing:
        print(f"⚠️  Missing packets: {missing}")
        print(f"NACK message to send: {build_nack('A1', missing)}")
        print("Image cannot be reconstructed until missing packets arrive")
    
    # Example 3: Simulate corrupt packets (CRC mismatch)
    print("\n" + "=" * 60)
    print("EXAMPLE 3: Corrupt Packets (CRC Validation)")
    print("=" * 60)
    
    # Corrupt a packet by modifying payload
    corrupt_packets = packets.copy()
    if len(corrupt_packets) > 2:
        # Corrupt packet 2 by changing one character in payload
        parts = corrupt_packets[2].split('|')
        if len(parts) == 5:
            parts[4] = parts[4][:-2] + 'XX'  # Change last 2 chars
            corrupt_packets[2] = '|'.join(parts)
    
    data, missing = decode_packets_to_bytes_v2(corrupt_packets, img_id="A1")
    
    if missing:
        print(f"⚠️  Packets failed CRC validation: {missing}")
        print(f"NACK: {build_nack('A1', missing)}")
        print("Corrupt packets were automatically rejected")
    
    # Example 4: Multiple images in-flight
    print("\n" + "=" * 60)
    print("EXAMPLE 4: Multiple Images (Different Sessions)")
    print("=" * 60)
    
    # Simulate receiving packets from multiple images interleaved
    mixed_packets = [
        "IMG|A1|1/5|12345678|base64data1...",
        "IMG|B2|1/3|abcdef01|base64data1...",
        "IMG|A1|2/5|23456789|base64data2...",
        "IMG|B2|2/3|bcdef012|base64data2...",
        "IMG|A1|3/5|34567890|base64data3...",
        # ... etc
    ]
    
    # Decode session A1
    data_a1, missing_a1 = decode_packets_to_bytes_v2(mixed_packets, img_id="A1")
    print(f"Session A1: {len(missing_a1)} missing packets")
    
    # Decode session B2
    data_b2, missing_b2 = decode_packets_to_bytes_v2(mixed_packets, img_id="B2")
    print(f"Session B2: {len(missing_b2)} missing packets")
    
    print("\nEach session is tracked independently!")
    
    # Example 5: Out-of-order packets
    print("\n" + "=" * 60)
    print("EXAMPLE 5: Out-of-Order Packets")
    print("=" * 60)
    
    # Shuffle packets to simulate out-of-order arrival
    import random
    shuffled = packets.copy()
    random.shuffle(shuffled)
    
    print("Packets received in random order...")
    data, missing = decode_packets_to_bytes_v2(shuffled, img_id="A1")
    
    if not missing:
        print("✅ Image reconstructed successfully despite out-of-order arrival!")
        print("   Protocol automatically sorts packets by index")
    
    # Example 6: Real-time progressive decoding
    print("\n" + "=" * 60)
    print("EXAMPLE 6: Progressive Decoding (Real-time)")
    print("=" * 60)
    
    print("Simulating packets arriving one by one...")
    received = []
    for i, pkt in enumerate(packets, 1):
        received.append(pkt)
        data, missing = decode_packets_to_bytes_v2(received, img_id="A1")
        
        if i % 5 == 0 or not missing:  # Print every 5 packets or when complete
            status = "COMPLETE" if not missing else f"{len(received)}/{len(packets)} received"
            print(f"  Packet {i}: {status}")
        
        if not missing:
            print("✅ All packets received! Image ready.")
            break
    
    print("\n" + "=" * 60)
    print("PROTOCOL FEATURES:")
    print("=" * 60)
    print("✓ CRC32 validation detects corrupt packets")
    print("✓ Session IDs allow multiple images in-flight")
    print("✓ Packets can arrive in any order")
    print("✓ NACK messages request missing/corrupt packets")
    print("✓ Progressive decoding shows partial images")
    print("✓ Backward compatible with v1 protocol")

if __name__ == "__main__":
    main()

# Made with Bob
