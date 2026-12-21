import {
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr'
import type { HubConnection } from '@microsoft/signalr'
import { getSignalRAccessToken } from '@/services/http/authTokens'

type SignalREventName =
  | 'RobotTelemetryUpdated'
  | 'RobotSessionUpdated'
  | 'RobotMapUpdated'
  | 'JobStatusChanged'
  | 'JobStepChanged'
  | 'AutoChargeStarted'
  | 'LibrarianNotification'
  | 'MobileDeviceStatusChanged'

type SignalREventHandler<T> = (payload: T) => void

class SignalRClient {
  private connection: HubConnection | null = null

  private handlers: Partial<
    Record<SignalREventName, Array<SignalREventHandler<unknown>>>
  > = {}

  private runtimeSubscriptions = new Set<string>()
  private robotSubscriptions = new Set<string>()
  private mapSubscriptions = new Set<string>()
  private librarianSubscriptionCount = 0

  async start(): Promise<void> {
    if (
      this.connection?.state === HubConnectionState.Connected ||
      this.connection?.state === HubConnectionState.Connecting ||
      this.connection?.state === HubConnectionState.Reconnecting
    ) {
      return
    }

    if (!this.connection) {
      this.connection = new HubConnectionBuilder()
        .withUrl(import.meta.env.VITE_SIGNALR_URL ?? '/robotHub', {
          accessTokenFactory: () => getSignalRAccessToken(),
        })
        .withAutomaticReconnect()
        .configureLogging(LogLevel.Warning)
        .build()

      this.connection.on('RobotTelemetryUpdated', (payload) => {
        this.emit('RobotTelemetryUpdated', payload)
      })
      this.connection.on('RobotSessionUpdated', (payload) => {
        this.emit('RobotSessionUpdated', payload)
      })
      this.connection.on('RobotMapUpdated', (payload) => {
        this.emit('RobotMapUpdated', payload)
      })
      this.connection.on('JobStatusChanged', (payload) => {
        this.emit('JobStatusChanged', payload)
      })
      this.connection.on('JobStepChanged', (payload) => {
        this.emit('JobStepChanged', payload)
      })
      this.connection.on('AutoChargeStarted', (payload) => {
        this.emit('AutoChargeStarted', payload)
      })
      this.connection.on('LibrarianNotification', (payload) => {
        this.emit('LibrarianNotification', payload)
      })
      this.connection.on('MobileDeviceStatusChanged', (payload) => {
        this.emit('MobileDeviceStatusChanged', payload)
      })
      this.connection.onreconnected(() => {
        this.runtimeSubscriptions.forEach((runtimeId) => {
          void this.connection?.invoke('SubscribeRuntime', runtimeId)
        })
        this.robotSubscriptions.forEach((robotId) => {
          void this.connection?.invoke('SubscribeRobot', robotId)
        })
        this.mapSubscriptions.forEach((mapId) => {
          void this.connection?.invoke('SubscribeMap', mapId)
        })
        if (this.librarianSubscriptionCount > 0) {
          void this.connection?.invoke('SubscribeLibrarian')
        }
      })
    }

    try {
      try {
        await this.connection.start()
      } catch (error) {
        if (!isUnauthorized(error)) throw error
        const token = await getSignalRAccessToken(true)
        if (!token) return
        await this.connection.start()
      }

      for (const runtimeId of this.runtimeSubscriptions) {
        await this.connection.invoke('SubscribeRuntime', runtimeId)
      }
      for (const robotId of this.robotSubscriptions) {
        await this.connection.invoke('SubscribeRobot', robotId)
      }
      for (const mapId of this.mapSubscriptions) {
        await this.connection.invoke('SubscribeMap', mapId)
      }
      if (this.librarianSubscriptionCount > 0) {
        await this.connection.invoke('SubscribeLibrarian')
      }
    } catch (error) {
      console.warn('Không thể kết nối SignalR.', error)
    }
  }

  async subscribeRobot(robotId: string): Promise<void> {
    if (!robotId) return
    this.robotSubscriptions.add(robotId)
    await this.start()

    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('SubscribeRobot', robotId)
    }
  }

  async unsubscribeRobot(robotId: string): Promise<void> {
    this.robotSubscriptions.delete(robotId)
    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('UnsubscribeRobot', robotId)
    }
  }

  async subscribeMap(mapId: string): Promise<void> {
    if (!mapId) return
    this.mapSubscriptions.add(mapId)
    await this.start()

    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('SubscribeMap', mapId)
    }
  }

  async unsubscribeMap(mapId: string): Promise<void> {
    this.mapSubscriptions.delete(mapId)
    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('UnsubscribeMap', mapId)
    }
  }

  async sendManualVelocity(
    robotId: string,
    linearX: number,
    linearY: number,
    angularZ: number,
  ): Promise<void> {
    if (!robotId || this.connection?.state !== HubConnectionState.Connected) return
    await this.connection.invoke('SendManualVelocity', robotId, linearX, linearY, angularZ)
  }

  async subscribeRuntime(runtimeId: string): Promise<void> {
    this.runtimeSubscriptions.add(runtimeId)
    await this.start()

    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('SubscribeRuntime', runtimeId)
    }
  }

  async unsubscribeRuntime(runtimeId: string): Promise<void> {
    this.runtimeSubscriptions.delete(runtimeId)

    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('UnsubscribeRuntime', runtimeId)
    }
  }

  async subscribeLibrarian(): Promise<void> {
    this.librarianSubscriptionCount += 1
    await this.start()
    if (this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('SubscribeLibrarian')
    }
  }

  async unsubscribeLibrarian(): Promise<void> {
    this.librarianSubscriptionCount = Math.max(0, this.librarianSubscriptionCount - 1)
    if (this.librarianSubscriptionCount === 0 && this.connection?.state === HubConnectionState.Connected) {
      await this.connection.invoke('UnsubscribeLibrarian')
    }
  }

  subscribe<T>(
    event: SignalREventName,
    handler: SignalREventHandler<T>,
  ): () => void {
    if (!this.handlers[event]) {
      this.handlers[event] = []
    }

    const handlers = this.handlers[event] as Array<SignalREventHandler<T>>
    handlers.push(handler)

    return () => {
      const index = handlers.indexOf(handler)

      if (index >= 0) {
        handlers.splice(index, 1)
      }
    }
  }

  private emit<T>(event: SignalREventName, payload: T) {
    const callbacks = this.handlers[event] ?? []
    callbacks.forEach((callback) => callback(payload))
  }
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof Error && /401|unauthorized/i.test(error.message)
}

export const signalRClient = new SignalRClient()
