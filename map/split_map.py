import os
import shutil
from PIL import Image

def split_image(image_path, tile_size=256):
    filename = os.path.basename(image_path)
    name, ext = os.path.splitext(filename)
    
    # Create output directory
    output_dir = os.path.join(os.path.dirname(image_path), name)
    if os.path.exists(output_dir):
        shutil.rmtree(output_dir)
    os.makedirs(output_dir, exist_ok=True)
        
    img = Image.open(image_path)
    width, height = img.size
    
    print(f"Processing {filename} ({width}x{height})...")
    
    rows = (height + tile_size - 1) // tile_size
    cols = (width + tile_size - 1) // tile_size
    
    for row in range(rows):
        for col in range(cols):
            x = col * tile_size
            y = row * tile_size
            
            # Crop box is (left, upper, right, lower)
            box = (x, y, min(x + tile_size, width), min(y + tile_size, height))
            tile = img.crop(box)
            
            # If the tile is smaller than tile_size (edge cases), create a new canvas?
            # Usually for tile maps, edge tiles can be smaller or padded.
            # The user requirement says "divided into N 256*256 small pictures".
            # If I just save the crop, Cocos Sprite will handle the size.
            # However, for a grid system, it's often better if they are uniform or we handle the offset.
            # Let's just save the crop for now.
            
            tile_filename = f"l_{name}_{row}_{col}{ext}"
            tile_path = os.path.join(output_dir, tile_filename)
            tile.save(tile_path)
            print(f"Saved {tile_filename}")

def main():
    current_dir = os.path.dirname(os.path.abspath(__file__))
    files = os.listdir(current_dir)
    
    for f in files:
        if f.lower().endswith(('.jpg', '.jpeg', '.png')) and not os.path.isdir(os.path.join(current_dir, f)):
            split_image(os.path.join(current_dir, f))

if __name__ == "__main__":
    main()
