import { afterEach, describe, expect, it } from 'vitest'

import {
  DEFAULT_SERVERS,
  detectLanServerAddress,
  inviteLink,
  isPrivateIp,
  sanitize,
  saveServers,
  serverHttpBase,
  serverWsUrl,
  signalHasPort,
  withLanPort,
  type NetServers,
} from '../src/shared/net/servers'

const cfg = (patch: Partial<NetServers>): NetServers => sanitize({ ...DEFAULT_SERVERS, ...patch })

describe('LAN uses the host Wi-Fi/hotspot IP address', () => {
  it('recognises private Wi-Fi/hotspot ranges and rejects public addresses', () => {
    expect(isPrivateIp('192.168.43.1')).toBe(true) // Android hotspot gateway
    expect(isPrivateIp('192.168.1.20')).toBe(true) // home Wi-Fi
    expect(isPrivateIp('10.0.15.48')).toBe(true)
    expect(isPrivateIp('172.20.10.1')).toBe(true) // iPhone hotspot
    expect(isPrivateIp('172.31.255.1')).toBe(true)
    expect(isPrivateIp('172.32.0.1')).toBe(false)
    expect(isPrivateIp('8.8.8.8')).toBe(false)
    expect(isPrivateIp('lutangai.example.com')).toBe(false)
    expect(isPrivateIp('localhost')).toBe(true)
    expect(isPrivateIp('')).toBe(false)
  })

  it('adds the default LUTANGAI port to a bare IP', () => {
    expect(withLanPort('192.168.43.1')).toBe('192.168.43.1:9000')
    expect(withLanPort('http://192.168.1.20/')).toBe('192.168.1.20:9000')
    expect(withLanPort('192.168.1.20:9123')).toBe('192.168.1.20:9123')
    expect(withLanPort('lutangai.example.com')).toBe('lutangai.example.com')
    expect(withLanPort('')).toBe('')
    expect(signalHasPort('192.168.1.20:9000')).toBe(true)
    expect(signalHasPort('192.168.1.20')).toBe(false)
  })

  it('normalises saved servers to ws/http URLs on the host IP', () => {
    expect(sanitize({ signal: '192.168.43.1' }).signal).toBe('192.168.43.1:9000')
    expect(serverWsUrl(cfg({ signal: '192.168.43.1' }))).toBe('ws://192.168.43.1:9000/ws')
    expect(serverWsUrl(cfg({ signal: '192.168.1.20:9000', wsPath: '/ws' }))).toBe('ws://192.168.1.20:9000/ws')
    expect(serverHttpBase(cfg({ signal: '172.20.10.1' }))).toBe('http://172.20.10.1:9000')
    expect(serverWsUrl(cfg({ signal: '' }))).toBeNull()
    expect(serverWsUrl(cfg({ signal: 'example.com', secure: true }))).toBe('wss://example.com/ws')
  })

  it('detects the LAN server from a page opened on the hotspot IP', () => {
    const g = globalThis as Record<string, unknown>
    const prev = g.location
    try {
      g.location = { host: '192.168.43.1:9000', hostname: '192.168.43.1', port: '9000', href: 'http://192.168.43.1:9000/', pathname: '/' }
      expect(detectLanServerAddress()).toBe('192.168.43.1:9000')
      // a Vite dev port is not the LUTANGAI server: do not guess an IP from it
      g.location = { host: '192.168.1.20:5173', hostname: '192.168.1.20', port: '5173', href: 'http://192.168.1.20:5173/', pathname: '/' }
      expect(detectLanServerAddress()).toBe('')
      g.location = { host: 'localhost:5173', hostname: 'localhost', port: '5173', href: 'http://localhost:5173/', pathname: '/' }
      expect(detectLanServerAddress()).toBe('')
    } finally {
      if (prev === undefined) delete g.location
      else g.location = prev
    }
  })

  it('builds LAN invite links on the host IP, never localhost', () => {
    const g = globalThis as Record<string, unknown>
    const prev = g.location
    saveServers({ signal: '192.168.43.1:9000', secure: false })
    try {
      g.location = { host: 'localhost:5173', hostname: 'localhost', port: '5173', href: 'http://localhost:5173/', pathname: '/' }
      const lan = inviteLink('K7QF2', 'lan')
      expect(lan).toContain('http://192.168.43.1:9000/')
      expect(lan).toContain('room=K7QF2')
      expect(lan).toContain('net=lan')
      expect(lan).not.toContain('localhost')
      expect(inviteLink('K7QF2', 'internet')).toContain('http://localhost:5173/')
    } finally {
      saveServers({ signal: '' })
      if (prev === undefined) delete g.location
      else g.location = prev
    }
  })

  afterEach(() => {
    saveServers({ signal: '' })
  })
})
