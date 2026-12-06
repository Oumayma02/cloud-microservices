
# Image officielle Node.js
FROM node:20-alpine

# Dossier de travail dans le conteneur
WORKDIR /app

# Copier les fichiers de dépendances
COPY package*.json ./

# Installer les dépendances
RUN npm install

# Copier le code de l'application
COPY . .

# Port utilisé par Express
EXPOSE 3000

# Démarrer le microservice
CMD ["npm", "start"]
