/* Protobuf of the Spotify clients' extended metadata (BatchedEntityRequest / BatchedExtensionResponse, as in librespot), reduced to the track ISRCs */
const TRACK_V4 = 10;

type ProtoField = { no: number; value: bigint | Uint8Array };

const utf8 = new TextDecoder();

function encodeVarint(value: number): number[] {
	const bytes: number[] = [];
	let rest = value;

	while (rest > 127) {
		bytes.push((rest & 127) | 128);
		rest >>>= 7;
	}
	bytes.push(rest);

	return bytes;
}

function encodeBytesField(no: number, value: Uint8Array): Buffer {
	return Buffer.concat([Buffer.from(encodeVarint((no << 3) | 2)), Buffer.from(encodeVarint(value.length)), value]);
}

function readFields(buffer: Uint8Array): ProtoField[] {
	const fields: ProtoField[] = [];
	let at = 0;

	const readVarint = (): bigint => {
		let result = 0n;
		let shift = 0n;
		let byte = 128;

		while (byte & 128) {
			const next = buffer[at++];
			if (next === undefined) throw new Error("truncated protobuf varint");

			byte = next;
			result |= BigInt(byte & 127) << shift;
			shift += 7n;
		}

		return result;
	};

	while (at < buffer.length) {
		const key = Number(readVarint());
		const no = key >> 3;
		const wireType = key & 7;

		if (wireType === 0) {
			fields.push({ no, value: readVarint() });
		} else if (wireType === 2) {
			const length = Number(readVarint());
			if (at + length > buffer.length) throw new Error("truncated protobuf field");

			fields.push({ no, value: buffer.subarray(at, at + length) });
			at += length;
		} else if (wireType === 1) {
			at += 8;
		} else if (wireType === 5) {
			at += 4;
		} else {
			throw new Error(`unsupported protobuf wire type ${wireType}`);
		}
	}

	return fields;
}

export function encodeTrackMetadataRequest(trackIds: string[]): Uint8Array<ArrayBuffer> {
	const query = encodeBytesField(2, Buffer.from([8, TRACK_V4]));

	return new Uint8Array(Buffer.concat(trackIds.map((id) => encodeBytesField(2, Buffer.concat([encodeBytesField(1, Buffer.from(`spotify:track:${id}`)), query])))));
}

/* BatchedExtensionResponse.extended_metadata (2) -> extension_data (3) -> entity_uri (2) and Any.value (3 -> 2), a Track whose external_id (10) holds type (1) and id (2) */
export function readTrackIsrcs(body: Uint8Array): Record<string, string> {
	const isrcs: Record<string, string> = {};

	for (const array of readFields(body)) {
		if (array.no !== 2 || typeof array.value === "bigint") continue;

		for (const data of readFields(array.value)) {
			if (data.no !== 3 || typeof data.value === "bigint") continue;

			let uri = "";
			let track: Uint8Array | undefined;

			for (const field of readFields(data.value)) {
				if (typeof field.value === "bigint") continue;

				if (field.no === 2) uri = utf8.decode(field.value);
				if (field.no !== 3) continue;

				for (const any of readFields(field.value)) {
					if (any.no === 2 && typeof any.value !== "bigint") track = any.value;
				}
			}

			if (!uri.startsWith("spotify:track:") || !track) continue;

			for (const external of readFields(track)) {
				if (external.no !== 10 || typeof external.value === "bigint") continue;

				let type = "";
				let id = "";

				for (const field of readFields(external.value)) {
					if (typeof field.value === "bigint") continue;

					if (field.no === 1) type = utf8.decode(field.value);
					if (field.no === 2) id = utf8.decode(field.value);
				}

				if (type === "isrc" && id) isrcs[uri.slice("spotify:track:".length)] = id.replaceAll("-", "").toUpperCase();
			}
		}
	}

	return isrcs;
}
