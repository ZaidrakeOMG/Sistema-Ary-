const express = require('express');
const path = require('path');

const app = express();
const port = 3000;


app.use(express.static(__dirname));

// Ruta principal
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});


const localIP = '10.20.20.154';

// Escucha en todas las interfaces
app.listen(port, '0.0.0.0', () => {
  console.log(`Servidor corriendo en tu red: http://${localIP}:${port}`);
  console.log(`Desde tu celular, abre esta URL en el navegador de la misma red Wi-Fi: http://${localIP}:${port}`);
});
