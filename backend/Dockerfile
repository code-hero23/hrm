# Use Node.js LTS
FROM node:20-slim

# Install build dependencies for native modules (sqlite3) and libheif-examples for HEIC->JPEG conversion
RUN apt-get update && apt-get install -y python3 make g++ libheif-examples && rm -rf /var/lib/apt/lists/*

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
