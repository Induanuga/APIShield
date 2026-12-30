// Dummy backend. POST /_fail?on=true makes it return 500s, to demo the breaker.
import express from 'express';
const app = express();
const name = process.env.NAME ?? 'service';
let failing = false;
app.post('/_fail', (req, res) => { failing = req.query.on === 'true'; res.json({ name, failing }); });
app.use((req, res) => { res.status(failing ? 500 : 200).json({ service: name, path: req.path, failing }); });
app.listen(Number(process.env.PORT ?? 9001));
