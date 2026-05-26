const mongoose = require('mongoose');
const dotenv = require('dotenv');
const dns = require('dns');

dns.setServers(['8.8.8.8', '1.1.1.1']);
dotenv.config();

const Bin = require('./models/Bin');

const check = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        const indexes = await Bin.collection.indexes();
        console.log('Indexes on bins:', JSON.stringify(indexes, null, 2));
        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}
check();
