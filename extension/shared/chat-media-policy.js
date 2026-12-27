(() => {
    if (globalThis.VipChatMediaPolicy) return;

    const maxBytes = 8 * 1024 * 1024;
    const route = /^\/community\/chat\/?$/;
    const types = Object.freeze({
        png: 'image/png', gif: 'image/gif', jpg: 'image/jpeg', webp: 'image/webp',
    });
    const previewExtensions = /\.(?:png|apng|gif|jpe?g|webp|avif)$/i;

    const imageUrl = value => {
        if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\//i.test(value)
            || /[\u0000-\u0020\u007f\\]/.test(value)) return null;
        let url;
        try { url = new URL(value); } catch (_) { return null; }
        const host = url.hostname;
        // Browser-only previews always require a DNS hostname. The URL parser
        // normalises alternate numeric representations of IP addresses.
        if (url.protocol !== 'https:' || url.port || url.username || url.password
            || !/^[a-z0-9.-]+\.[a-z][a-z0-9-]*$/.test(host)
            || /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|onion|home\.arpa)$/.test(host)
            || !previewExtensions.test(url.pathname)) return null;
        url.hash = '';
        return url;
    };

    const isCatboxImage = url => url?.origin === 'https://files.catbox.moe'
        && !url.search && /^\/[a-z0-9]+\.(?:png|gif|jpe?g|webp|avif)$/i.test(url.pathname);

    const jpegSize = (bytes, view) => {
        let offset = 2;
        while (offset + 3 < bytes.length && bytes[offset++] === 0xff) {
            while (bytes[offset] === 0xff) offset++;
            const marker = bytes[offset++];
            if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) return null;
            const length = view.getUint16(offset);
            if (length < 2 || offset + length > bytes.length) return null;
            if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
                return length >= 8 ? [view.getUint16(offset + 5), view.getUint16(offset + 3)] : null;
            }
            offset += length;
        }
        return null;
    };

    const webpSize = (bytes, view) => {
        const chunk = view.getUint32(12);
        const length = view.getUint32(16, true);
        if (length + 20 > bytes.length) return null;
        if (chunk === 0x56503858 && length === 10) {
            const size = offset => 1 + bytes[offset] + (bytes[offset + 1] << 8) + (bytes[offset + 2] << 16);
            return [size(24), size(27)];
        }
        if (chunk === 0x5650384c && length >= 5 && bytes[20] === 0x2f) {
            const bits = view.getUint32(21, true);
            return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
        }
        if (chunk === 0x56503820 && length >= 10 && bytes[23] === 0x9d && view.getUint16(24) === 0x012a && !(bytes[20] & 1)) {
            return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
        }
        return null;
    };

    const inspectImage = bytes => {
        if (!(bytes instanceof Uint8Array) || bytes.length < 16 || bytes.length > maxBytes) return null;
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let extension;
        let size;
        if (bytes.length >= 45 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a
            && view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452
            && view.getUint32(bytes.length - 12) === 0 && view.getUint32(bytes.length - 8) === 0x49454e44) {
            extension = 'png';
            size = [view.getUint32(16), view.getUint32(20)];
        } else if (view.getUint32(0) === 0x47494638 && (view.getUint16(4) === 0x3761 || view.getUint16(4) === 0x3961)
            && bytes.at(-1) === 0x3b) {
            extension = 'gif';
            size = [view.getUint16(6, true), view.getUint16(8, true)];
        } else if (view.getUint16(0) === 0xffd8 && view.getUint16(bytes.length - 2) === 0xffd9) {
            extension = 'jpg';
            size = jpegSize(bytes, view);
        } else if (bytes.length >= 26 && view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250
            && view.getUint32(4, true) === bytes.length - 8) {
            extension = 'webp';
            size = webpSize(bytes, view);
        }
        const [width, height] = size || [];
        if (!width || !height || width > 4096 || height > 4096 || width * height > 12 * 1024 * 1024) return null;
        return { extension, mime: types[extension], width, height };
    };

    globalThis.VipChatMediaPolicy = Object.freeze({ route, maxBytes, types, imageUrl, isCatboxImage, inspectImage });
})();
