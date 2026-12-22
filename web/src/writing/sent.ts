import type { Sent } from '../board/board';

export type PostSent = Sent & { call: Extract<Sent['call'], { type: 'post' }> };

export const isPost = (sent: Sent): sent is PostSent => sent.call.type === 'post';
