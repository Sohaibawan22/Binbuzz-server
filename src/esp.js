const express = require('express');
const mongoose = require('mongoose');
const mqtt = require('mqtt');
const dotenv = require('dotenv');
const Bin = require('./models/Bin');

dotenv.config();

const app = express();

const PORT = 3000;

const MONGO_URI = process.env.MONGO_URI || 'mongodb://root:root@ac-bivffbv-shard-00-00.ezgprjp.mongodb.net:27017,ac-bivffbv-shard-00-01.ezgprjp.mongodb.net:27017,ac-bivffbv-shard-00-02.ezgprjp.mongodb.net:27017/BINBUZZ?ssl=true&replicaSet=atlas-143e56-shard-0&authSource=admin&appName=Cluster';

const MQTT_BROKER_URL = 'mqtt://broker.emqx.io';

const TOPIC = 'binbuzz/data/+';

const MAX_BIN_HEIGHT_CM = 100;

app.use(express.json());

const connectDB = async () => {
    try {
        console.log('🔗 Connecting to MongoDB...');
        await mongoose.connect(MONGO_URI);
        console.log('✅ MongoDB Connected Successfully!');
    } catch (err) {
        console.log('❌ MongoDB Connection Failed:', err.message);
        process.exit(1);
    }
};

const client = mqtt.connect(MQTT_BROKER_URL);

client.on('connect', () => {
    console.log('✅ MQTT Client Connected.');

    client.subscribe(TOPIC, (err) => {
        if (!err) {
            console.log(`Subscribed to ${TOPIC}`);
        }
    });
});

client.on('message', async (topic, message) => {
    try {
        const payload = JSON.parse(message.toString());

        console.log('📩 MQTT Data:', payload);

        if (
            !payload.binId ||
            payload.fillDistance === undefined ||
            payload.latitude === undefined ||
            payload.longitude === undefined
        ) {
            console.log('❌ Invalid Payload');
            return;
        }

        const fillDistance = payload.fillDistance;

        let fillPercentage =
            ((MAX_BIN_HEIGHT_CM - fillDistance) /
                MAX_BIN_HEIGHT_CM) *
            100;

        fillPercentage = Math.max(
            0,
            Math.min(100, fillPercentage)
        );

        const currentStatus =
            fillPercentage >= 80
                ? 'Full'
                : fillPercentage > 0
                ? 'Partially Full'
                : 'Empty';

        const updatedBin = await Bin.findOneAndUpdate(
            { binId: payload.binId },
            {
                binId: payload.binId,
                location: payload.location || 'Smart Bin',
                sector: payload.sectorName || 'Main Sector',
                level: fillPercentage,
                fillLevel: fillPercentage,
                latitude: payload.latitude,
                longitude: payload.longitude,

                geoLocation: {
                    type: 'Point',
                    coordinates: [
                        payload.longitude,
                        payload.latitude
                    ]
                },

                status: currentStatus,
                lastUpdated: new Date()
            },
            {
                upsert: true,
                new: true,
                runValidators: true
            }
        );

        console.log(
            `✅ Bin Saved: ${updatedBin.binId} | ${updatedBin.fillLevel.toFixed(1)}%`
        );

        if (updatedBin.fillLevel >= 80) {
            console.log(`🚨 ALERT: ${updatedBin.binId} is FULL`);
        }

    } catch (error) {
        console.error('❌ MQTT Message Processing Error:', error);
    }
});

app.get('/api/bins', async (req, res) => {
    try {
        const allBins = await Bin.find({});
        res.status(200).json(allBins);
    } catch (error) {
        console.log(error);
        res.status(500).json({
            message: 'Failed to retrieve bin data'
        });
    }
});

connectDB().then(() => {
    app.listen(PORT, () => {
        console.log(
            `🚀 Express Server running on port ${PORT}`
        );
    });
});