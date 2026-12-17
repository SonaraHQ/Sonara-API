import { encodeTrackMetadataRequest, readTrackIsrcs } from "@/utils/extended-metadata.js";
import { describe, expect, it } from "vitest";

/* A real answer of spclient extended-metadata for Memory Reboot and Never Gonna Give You Up (TRACK_V4) */
const RESPONSE = [
	"EqENCgwIyAEQ+IAFGICangEQChqaBgoeCMgBEhAzMjMyMzAzMjQzNDMzMjM1IP/CBCiAmp4BEiRzcG90aWZ5OnRyYWNrOjFBN3FQZmJjeVJWRWRjWml3VEZoWkka0QUKKnR5cGUuZ29vZ2xlYXBpcy5jb20vc3Bv",
	"dGlmeS5tZXRhZGF0YS5UcmFjaxKiBQoQM/+htozlQF2XbZ6i+n0/XhINTWVtb3J5IFJlYm9vdBrhAQoQInzVAQMWTQaMt/Q27BaWDRINTWVtb3J5IFJlYm9vdBoYChCcQtR0oWhDOYH1u2eQyr18EgRWw5hKGhsK",
	"EH6nRU/CdEN+qlEbhRTD87cSB05hcnZlbnQgAioEVsOYSjIHCM4fEAIYGooBYAoeChSrZ2FtAAAeAkKnHMqCeo0KvaB+SRAAGNgEINgECh4KFKtnYW0AAEhRQqccyoJ6jQq9oH5JEAEYgAEggAEKHgoUq2dhbQAA",
	"snNCpxzKgnqNCr2gfkkQAhiACiCACsoBEgoQ7eY7RnguRuGQRSVfMsD/DyIYChCcQtR0oWhDOYH1u2eQyr18EgRWw5hKIhsKEH6nRU/CdEN+qlEbhRTD87cSB05hcnZlbnQoAjACOJDIGUCGAVIUCgRpc3JjEgxR",
	"TTRUVzIzMDcxMDVaHhoEUlVYQyoEZnJlZSoHcHJlbWl1bSoHc2h1ZmZsZXoYChT8aWmJAizrLsNSIJvXpRtZEIcP+RAGiAGw0P+dBqoBEgoQ7eY7RnguRuGQRSVfMsD/D7IBA3p4eMIBFAoQx0kug+3gRa6cE0TX",
	"6mxRqBAB2gENTWVtb3J5IFJlYm9vdIICGgoQnELUdKFoQzmB9btnkMq9fBIEVsOYShgBggIdChB+p0VPwnRDfqpRG4UUw/O3EgdOYXJ2ZW50GAGiAiRzcG90aWZ5OnRyYWNrOjFRNjhvb2RpdnpLaklEblBUWEZ5",
	"ODO6Ai4KLBgDUigKJGVkZTYzYjQ2LTc4MmUtNDZlMS05MDQ1LTI1NWYzMmMwZmYwZhADygIWChQKEMdJLoPt4EWunBNE1+psUagQAdgCAOICDhIMCLyS3J0GEIC3k7YBGvEGCh4IyAESEDMzNDU0NjQ0MzkzNTM5",
	"Mzgg+IAFKICangESJHNwb3RpZnk6dHJhY2s6NHVMVTZoTUNqTUk3NU0xQTJ0S1VRQxqoBgoqdHlwZS5nb29nbGVhcGlzLmNvbS9zcG90aWZ5Lm1ldGFkYXRhLlRyYWNrEvkFChCTvEFKYGdHsrYSSR74PVo+EhdO",
	"ZXZlciBHb25uYSBHaXZlIFlvdSBVcBrhAQoQ3zFWpByeTf+okXOs8ZNU+hIaV2hlbmV2ZXIgWW91IE5lZWQgU29tZWJvZHkaHwoQCMQbaZkwTgWV4DkToVZgWRILUmljayBBc3RsZXkgASoNU29ueSBNdXNpYyBD",
	"RzIHCIYfEBYYGIoBYAoeChSrZ2FtAAAeAiVeExq8FBCDO+lWcxAAGNgEINgECh4KFKtnYW0AAEhRJV4TGrwUEIM76VZzEAEYgAEggAEKHgoUq2dhbQAAsnMlXhMavBQQgzvpVnMQAhiACiCACsoBEgoQqpRoU50Z",
	"QAykwy/cFZkmqSIfChAIxBtpmTBOBZXgOROhVmBZEgtSaWNrIEFzdGxleSgCMAI4iokaQApSFAoEaXNyYxIMR0JBUkw5MzAwMTM1WhoSACoEZnJlZSoHcHJlbWl1bSoHc2h1ZmZsZWqQAQoQEnDwi54KTZeEzV1x",
	"+JqyJloaGgAqBGZyZWUqB3ByZW1pdW0qB3NodWZmbGV6GAoUQKeAsjHl7RMEg77HkXtsmk+KRwgQBsIBFAoQKKhAC137S2eVL/JMiWiwIhABugIuCiwYA1IoCiQ3Y2JkOGJjNy0xYTU1LTQyM2QtOWRmNy03N2Jj",
	"M2E2OTRiYmUQA4gB7L2AxQGqARIKEKqUaFOdGUAMpMMv3BWZJqmyAQJlbsIBFAoQKTDoYPuFRwO9Qas8JhH3lxAB2gEXTmV2ZXIgR29ubmEgR2l2ZSBZb3UgVXCCAiEKEAjEG2mZME4FleA5E6FWYFkSC1JpY2sg",
	"QXN0bGV5GAGiAiRzcG90aWZ5OnRyYWNrOjB5TnR0QVZ3TXIzOXF5T0RITklrclm6Ai4KLBgDUigKJGFhOTQ2ODUzLTlkMTktNDAwYy1hNGMzLTJmZGMxNTk5MjZhORADygIWChQKECkw6GD7hUcDvUGrPCYR95cQ",
	"AdgCAOICDRILCOivu+8EEMC9mi8=",
].join("");

describe("readTrackIsrcs", () => {
	it("reads the ISRC of every track of a real answer", () => {
		expect(readTrackIsrcs(Buffer.from(RESPONSE, "base64"))).toEqual({
			"1A7qPfbcyRVEdcZiwTFhZI": "QM4TW2307105",
			"4uLU6hMCjMI75M1A2tKUQC": "GBARL9300135",
		});
	});

	it("rejects a truncated answer", () => {
		expect(() => readTrackIsrcs(Buffer.from(RESPONSE, "base64").subarray(0, 100))).toThrow();
	});
});

describe("encodeTrackMetadataRequest", () => {
	it("asks TRACK_V4 for each track uri", () => {
		const request = Buffer.from(encodeTrackMetadataRequest(["1A7qPfbcyRVEdcZiwTFhZI"]));
		expect(request.toString("hex")).toBe(`122a0a2473706f746966793a747261636b3a31413771506662637952564564635a69775446685a491202080a`);
	});
});
