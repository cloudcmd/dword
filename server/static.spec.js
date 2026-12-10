import http from 'node:http';
import net from 'node:net';
import {
    mkdtempSync,
    writeFileSync,
    rmSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
import test from 'supertape';
import {dword} from './index.js';

function rawGet(port, path) {
    return new Promise((resolve, reject) => {
        const socket = net.connect(port, '127.0.0.1', () => {
            socket.write(`GET ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`);
        });
        
        let data = '';
        
        socket.on('data', (chunk) => {
            data += chunk;
        });
        
        socket.on('error', reject);
        
        socket.on('end', () => {
            const [statusLine] = data.split('\r\n\r\n');
            const [, status] = /HTTP\/1\.1 (\d+)/.exec(statusLine) || [];
            
            resolve({
                status: Number(status),
            });
        });
    });
}

function listen(options) {
    return new Promise((resolve) => {
        const app = express();
        
        app.use(dword(options));
        
        const server = http
            .createServer(app)
            .listen(0, '127.0.0.1', () => {
                const {port} = server.address();
                
                resolve({
                    port,
                    close: () => server.close(),
                });
            });
    });
}

test('dword: static: traversal outside the package directory should not be served', async (t) => {
    const outside = mkdtempSync(join(tmpdir(), 'dword-outside-'));
    const secret = join(outside, 'secret.txt');
    
    writeFileSync(secret, 'SENTINEL');
    
    const {port, close} = await listen({
        root: '/tmp',
    });
    
    const {status} = await rawGet(port, `/dword/../../../../../../../../../../../../..${secret}`);
    
    close();
    rmSync(outside, {
        recursive: true,
    });
    
    t.notEqual(status, 200, 'should not serve a file outside the package directory');
    t.end();
});

test('dword: static: file inside the package directory should still be served', async (t) => {
    const {port, close} = await listen({
        root: '/tmp',
    });
    
    const {status} = await rawGet(port, '/dword/package.json');
    
    close();
    
    t.equal(status, 200, 'should serve a file that legitimately lives in the package directory');
    t.end();
});
