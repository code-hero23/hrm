# Use Node.js LTS
FROM node:20-slim

# Install build dependencies, libheif-examples, and Python pillow-heif for complete iOS HEIC/HEIF decoding
RUN apt-get update && apt-get install -y python3 python3-venv make g++ libheif-examples && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/heic-venv && /opt/heic-venv/bin/pip install --no-cache-dir Pillow pillow-heif

# Create app directory
WORKDIR /usr/src/app

# Install dependencies
COPY package*.json ./
RUN npm install --production --build-from-source sqlite3

# Bundle app source
COPY . .

# Create uploads and data directory
RUN mkdir -p uploads data

# Expose the port from our backend code
EXPOSE 5018

# Start the server
CMD [ "node", "index.js" ]
