export type ToastTone = 'info' | 'drink' | 'you' | 'good' | 'warn';

export interface Toast {
  id: number;
  text: string;
  tone: ToastTone;
}

const MAX_VISIBLE = 4;

class Toasts {
  items = $state<Toast[]>([]);
  #id = 0;

  push(text: string, tone: ToastTone = 'info', ms = 3200): void {
    const id = ++this.#id;
    this.items = [...this.items, { id, text, tone }].slice(-MAX_VISIBLE);
    setTimeout(() => this.dismiss(id), ms);
  }

  dismiss(id: number): void {
    this.items = this.items.filter((t) => t.id !== id);
  }

  clear(): void {
    this.items = [];
  }
}

export const toasts = new Toasts();
