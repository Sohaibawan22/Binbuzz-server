const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const dns = require('dns');

// Use public DNS to resolve MongoDB SRV records on restricted networks
dns.setServers(['8.8.8.8', '1.1.1.1']);

dotenv.config();

const zonalManagerRoutes = require('./routes/zonalManagerRoutes');
const driversRouter = require('./routes/drivers');
const binsRouter = require('./routes/bins');
const sectorsRouter = require('./routes/sectors');
const dashboardRouter = require('./routes/dashboard');
const adminSweeperRouter = require('./routes/sweepers'); // Management API
const sweeperAppRoutes = require('./routes/sweeperAppRoutes'); // Consolidated Mobile App API
const sweeperAdminRoutes = require('./routes/sweeperAdmin'); // Sweeper Admin Panel API
const geofenceRouter = require('./routes/geofence');
const streetsRouter = require('./routes/streets');
const initMQTT = require('./services/mqttService');
const jwt = require('jsonwebtoken');
const Driver = require('./models/Driver');
const Sector = require('./models/Sector');

const parseAssignedSectors = (driverLike = {}) => {
  const raw = [driverLike.currentRoute, driverLike.sector, driverLike.route]
    .filter(Boolean)
    .join(',');
  return [...new Set(
    raw
      .split(/[;,|]/)
      .map((s) => s.trim())
      .filter((s) => s && s !== 'Unassigned' && s !== 'N/A')
  )];
};

const getDriverAssignedSectors = async (driverDoc) => {
  const fromDriver = parseAssignedSectors(driverDoc || {});
  let fromSectorDocs = [];
  if (driverDoc?._id) {
    const sectors = await Sector.find({ driverId: driverDoc._id }).select('name -_id');
    fromSectorDocs = sectors.map((s) => String(s.name || '').trim()).filter(Boolean);
  }
  return [...new Set([...fromDriver, ...fromSectorDocs])];
};


const app = express();
const http = require('http');
const { Server } = require('socket.io');

const server = http.createServer(app);

// ✅ Better CORS for Mobile + Web + Emulator
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  credentials: true
}));

app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ limit: '20mb', extended: true }));

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
});

// Socket.io Connection
io.on('connection', (socket) => {
  console.log('🔌 New client connected:', socket.id);

  const token =
    socket.handshake.auth?.token ||
    socket.handshake.query?.token ||
    (socket.handshake.headers?.authorization || '').replace('Bearer ', '');

  if (token) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'binbuzz-secret-key-2026');
      socket.join(`user:${decoded.id}`);
      if (decoded.role === 'driver') {
        Driver.findById(decoded.id).select('sector route currentRoute').then(async (driver) => {
          const sectors = await getDriverAssignedSectors(driver || {});
          sectors.forEach((sector) => socket.join(`sector:${String(sector).toLowerCase()}`));
        }).catch(() => {});
      } else if (decoded.role === 'zonal_manager') {
        const ZonalManager = require('./models/ZonalManager');
        ZonalManager.findById(decoded.id).select('sector').then((manager) => {
          if (manager && manager.sector) {
            socket.join(`sector:${String(manager.sector).toLowerCase()}`);
            console.log(`🔌 [Socket] Zonal Manager ${decoded.id} joined room sector:${String(manager.sector).toLowerCase()}`);
          }
        }).catch(() => {});
      }
    } catch (_err) {
      // Ignore invalid token for unauthenticated listeners
    }
  }

  socket.on('disconnect', () => {
    console.log('❌ Client disconnected:', socket.id);
  });
});

// ✅ Initialize MQTT Sensor Listener
console.log('📡 [Server] Initializing MQTT Sensor Listener...');
initMQTT(io);



// Make io available to routes
app.set('io', io);

// Health check endpoint to verify server is up
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', message: 'BinBuzz API running', socketActive: true });
});

// Main API Routes
app.use('/api/auth', zonalManagerRoutes);
app.use('/api/drivers', driversRouter);
app.use('/api/bins', binsRouter);
app.use('/api/sectors', sectorsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/sweepers', adminSweeperRouter); // Admin management of sweepers
app.use('/api/streets', streetsRouter);
app.use('/api/geofence', geofenceRouter);

// Consolidated Sweeper Mobile App Routes
app.use('/api', sweeperAppRoutes);

// Sweeper Admin Panel Routes (sectors, approve, etc.)
app.use('/api/admin', sweeperAdminRoutes);

// Global Error Handler for Payload Too Large
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') {
    console.error(`❌ Request Payload Too Large from ${req.ip} to ${req.originalUrl}`);
    return res.status(413).json({ message: 'The uploaded file or data is too large. Please retry with a smaller image.' });
  }
  console.error('Unhandled Server Error:', err.message);
  res.status(500).json({ message: 'Internal server error occurred.', error: err.message });
});

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI;
const HOST = '0.0.0.0'; // Important for mobile access
const os = require('os');
const networkInterfaces = os.networkInterfaces();
let LOCAL_IP = 'localhost';

// Find the first non-internal IPv4 address
for (const interfaceName in networkInterfaces) {
  const interfaces = networkInterfaces[interfaceName];
  for (const iface of interfaces) {
    if (iface.family === 'IPv4' && !iface.internal) {
      LOCAL_IP = iface.address;
      break;
    }
  }
}


if (!MONGO_URI) {
  console.error('❌ MONGO_URI is not defined in .env file');
  process.exit(1);
}

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log('✅ Connected to MongoDB');
  })
  .catch((err) => {
    console.error('❌ MongoDB connection error:', err.message);
    console.log('💡 Tip: Check MongoDB Atlas IP whitelist & internet connection.');
  });

// Start server (Accessible from Mobile + Emulator + Web)
server.listen(PORT, HOST, () => {
  console.log('-------------------------------------------');
  console.log(`🚀 Server running on:`);
  console.log(`🌐 Local:   http://localhost:${PORT}`);
  console.log(`📱 Mobile:  http://${LOCAL_IP}:${PORT}`);
  console.log(`🩺 Health:  http://${LOCAL_IP}:${PORT}/api/health`);
  console.log(`📡 API Base: http://${LOCAL_IP}:${PORT}/api`);
  console.log('-------------------------------------------');
});