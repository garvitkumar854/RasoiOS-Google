import { EventEmitter } from 'node:events';

export interface KitchenEvent {
  type: 'ORDER_CREATED' | 'ORDER_UPDATED' | 'PAYMENT_UPDATED';
  restaurantId: string;
  orderId: string;
  orderNumber: string;
  status: string;
  timestamp: string;
}

class TenantRealtimeBus extends EventEmitter {
  emitTenantEvent(event: KitchenEvent): void {
    this.emit(`restaurant:${event.restaurantId}`, event);
  }

  subscribeTenant(restaurantId: string, listener: (event: KitchenEvent) => void): () => void {
    const channel = `restaurant:${restaurantId}`;
    this.on(channel, listener);
    return () => {
      this.off(channel, listener);
    };
  }
}

export const realtimeBus = new TenantRealtimeBus();
