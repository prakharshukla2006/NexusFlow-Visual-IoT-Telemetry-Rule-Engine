/**
 * Dynamic Backend URL & WebSocket Endpoint Resolution
 * Supports localhost development, LAN IP access across devices/mobile, and Vite env overrides.
 */

const getHost = (): string => {
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return window.location.hostname;
  }
  return 'localhost';
};

const getHttpProtocol = (): string => {
  if (typeof window !== 'undefined' && window.location?.protocol === 'https:') {
    return 'https:';
  }
  return 'http:';
};

const getWsProtocol = (): string => {
  if (typeof window !== 'undefined' && window.location?.protocol === 'https:') {
    return 'wss:';
  }
  return 'ws:';
};

const envApi = (import.meta as any).env?.VITE_API_URL as string | undefined;
const envWs = (import.meta as any).env?.VITE_WS_URL as string | undefined;

export const API_BASE_URL: string =
  envApi || `${getHttpProtocol()}//${getHost()}:4000`;

export const WS_URL: string =
  envWs || `${getWsProtocol()}//${getHost()}:4000/ws/telemetry`;
