const mongoose = require('mongoose');
const dotenv = require('dotenv');
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
const path = require('path');
const Bin = require('./src/models/Bin');
const Driver = require('./src/models/Driver');
const Sweeper = require('./src/models/Sweeper');
const ZonalManager = require('./src/models/ZonalManager');

dotenv.config();

const inspect = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('--- BINS ---');
        const bins = await Bin.find();
        console.log(JSON.stringify(bins, null, 2));

        console.log('--- DRIVERS ---');
        const drivers = await Driver.find();
        console.log(JSON.stringify(drivers, null, 2));

        console.log('--- SWEEPERS ---');
        const sweepers = await Sweeper.find();
        console.log(JSON.stringify(sweepers, null, 2));

        console.log('--- MANAGERS ---');
        const managers = await ZonalManager.find();
        console.log(JSON.stringify(managers, null, 2));

        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
};

inspect();
