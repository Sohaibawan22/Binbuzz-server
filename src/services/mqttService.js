const mqtt = require('mqtt');
const Bin = require('../models/Bin');

const MQTT_BROKER_URL = process.env.MQTT_BROKER_URL || 'mqtt://broker.emqx.io';
const TOPIC = process.env.MQTT_TOPIC || 'binbuzz/data/+';
const MAX_BIN_HEIGHT_CM = 100;

const initMQTT = (io) => {
    const client = mqtt.connect(MQTT_BROKER_URL);

    client.on('connect', () => {
        console.log('✅ MQTT Client Connected to', MQTT_BROKER_URL);
        client.subscribe(TOPIC, (err) => {
            if (!err) {
                console.log(`📡 Subscribed to ${TOPIC}`);
            } else {
                console.error('❌ MQTT Subscription Error:', err);
            }
        });
    });

    client.on('message', async (topic, message) => {
        try {
            const payload = JSON.parse(message.toString());
            
            // Basic validation
            if (!payload.binId || payload.fillDistance === undefined || payload.latitude === undefined || payload.latitude === null) {
                console.warn('⚠️ Received incomplete MQTT payload:', payload);
                return;
            }

            const fillDistance = payload.fillDistance;
            let fillPercentage = ((MAX_BIN_HEIGHT_CM - fillDistance) / MAX_BIN_HEIGHT_CM) * 100;
            
            // Constrain between 0 and 100
            fillPercentage = Math.max(0, Math.min(100, fillPercentage));
            
            // Determine status
            const currentStatus = fillPercentage >= 80 ? 'Full' : (fillPercentage > 0 ? 'Partially Full' : 'Empty');

            // Prepare update data - matching schema and including legacy fields
            const updateData = {
                binId: payload.binId,
                location: payload.location || payload.sectorName || 'Updated by Sensor',
                level: fillPercentage,
                fillLevel: fillPercentage,
                sector: payload.sectorName || payload.sector || 'Unassigned',
                latitude: payload.latitude,
                longitude: payload.longitude,
                geoLocation: {
                    type: 'Point',
                    coordinates: [payload.longitude, payload.latitude]
                },
                status: currentStatus,
                fillDistance: fillDistance, // Storing extra info
                lastUpdated: new Date()
            };

            const updatedBin = await Bin.findOneAndUpdate(
                { binId: payload.binId }, 
                updateData,
                { upsert: true, new: true, setDefaultsOnInsert: true } 
            );
            
            const binObj = updatedBin.toObject();
            console.log(`[Sensor] Bin ${binObj.binId} updated: ${binObj.level.toFixed(1)}% (${binObj.status})`);

            // 🚀 Emit real-time event to all connected socket clients
            if (io) {
                console.log(`📡 [Socket] Emitting bin-update for ${binObj.binId}`);
                io.emit('bin-update', binObj);
                
                // Also emit the generic update event
                io.emit('data_updated', { resource: 'bins', id: binObj.binId });

                // Trigger alerts for high fill levels
                if (binObj.level >= 90) {
                    const sectorRoom = `sector:${String(binObj.sector || '').toLowerCase()}`;
                    console.log(`🚨 [Socket] Emitting bin-alert for ${binObj.binId}`);
                    io.to(sectorRoom).emit('bin-alert', {
                        type: 'High Level',
                        message: `Bin ${binObj.binId} is critically full!`,
                        data: binObj,
                        sector: binObj.sector,
                        threshold: 90,
                        action: 'navigate'
                    });

                    // Create persistent database alert for Zonal Manager
                    (async () => {
                        try {
                            const ZonalManager = require('../models/ZonalManager');
                            const SweeperAlert = require('../models/SweeperAlert');
                            const manager = await ZonalManager.findOne({ sector: binObj.sector });
                            
                            // Avoid spamming duplicate active alerts for the same bin within 15 minutes
                            const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
                            const existingAlert = await SweeperAlert.findOne({
                                type: 'full-bin',
                                message: new RegExp(`Bin ${binObj.binId}`, 'i'),
                                resolved: false,
                                createdAt: { $gte: fifteenMinsAgo }
                            });

                            if (!existingAlert) {
                                await SweeperAlert.create({
                                    type: 'full-bin',
                                    zonalManagerId: manager ? manager._id : null,
                                    message: `Bin ${binObj.binId} is critically full (${Math.round(binObj.level)}%) at ${binObj.location}`,
                                    latitude: binObj.latitude,
                                    longitude: binObj.longitude,
                                    timestamp: new Date()
                                });
                                console.log(`💾 [Alert] Persistent full-bin alert created for ${binObj.binId}`);
                            }
                        } catch (alertErr) {
                            console.error('❌ Error creating persistent bin alert:', alertErr);
                        }
                    })();
                }
            }

            
        } catch (error) {
            console.error('❌ MQTT Message Processing Error:', error);
        }
    });

    client.on('error', (err) => {
        console.error('❌ MQTT Client Error:', err);
    });

    return client;
};

module.exports = initMQTT;
