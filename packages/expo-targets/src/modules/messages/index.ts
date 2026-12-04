import { requireNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

/** iOS-only native module, resolved on first use (never at import). */
function native() {
  return requireNativeModule('ExpoTargetsMessages');
}

export type PresentationStyle = 'compact' | 'expanded';

export interface MessageLayout {
  caption: string;
  subcaption?: string;
  trailingCaption?: string;
  trailingSubcaption?: string;
  imageUrl?: string;
  mediaFileUrl?: string;
  url?: string;
}

export interface ConversationInfo {
  conversationId: string;
  remoteParticipantIds: string[];
  participantCount: number;
  hasSelectedMessage: boolean;
}

export interface SelectedMessage {
  url?: string;
  caption?: string;
  subcaption?: string;
  trailingCaption?: string;
  trailingSubcaption?: string;
}

export interface AttachmentPayload {
  /** Alternate filename shown in Messages. */
  filename?: string;
  /** UTF-8 text written to a temp file and inserted. */
  contents?: string;
}

export class Messages {
  getPresentationStyle(): PresentationStyle | null {
    if (Platform.OS !== 'ios') {
      return null;
    }
    return native().getPresentationStyle();
  }

  requestPresentationStyle(style: PresentationStyle): void {
    if (Platform.OS !== 'ios') {
      return;
    }
    native().requestPresentationStyle(style);
  }

  sendMessage(layout: MessageLayout): void {
    if (Platform.OS !== 'ios') {
      return;
    }
    native().sendMessage(layout);
  }

  sendUpdate(layout: MessageLayout, sessionId: string): void {
    if (Platform.OS !== 'ios') {
      return;
    }
    native().sendUpdate(layout, sessionId);
  }

  createSession(): string | null {
    if (Platform.OS !== 'ios') {
      return null;
    }
    return native().createSession();
  }

  insertAttachment(payload: AttachmentPayload = {}): Promise<boolean> {
    if (Platform.OS !== 'ios') {
      return Promise.resolve(false);
    }
    return Promise.resolve(native().insertAttachment(payload)).then(Boolean);
  }

  getConversationInfo(): ConversationInfo | null {
    if (Platform.OS !== 'ios') {
      return null;
    }
    return native().getConversationInfo();
  }

  addEventListener(
    eventName: 'onPresentationStyleChange',
    listener: (style: PresentationStyle) => void
  ) {
    if (Platform.OS !== 'ios') {
      return { remove: () => {} };
    }
    return native().addListener(
      eventName,
      (event: { presentationStyle: PresentationStyle }) => {
        listener(event.presentationStyle);
      }
    );
  }
}

// Standalone functions for backwards compatibility.
const shared = new Messages();
export const getPresentationStyle = () => shared.getPresentationStyle();
export const requestPresentationStyle = (style: PresentationStyle) =>
  shared.requestPresentationStyle(style);
export const sendMessage = (layout: MessageLayout) =>
  shared.sendMessage(layout);
export const sendUpdate = (layout: MessageLayout, sessionId: string) =>
  shared.sendUpdate(layout, sessionId);
export const createSession = () => shared.createSession();
export const insertAttachment = (payload: AttachmentPayload = {}) =>
  shared.insertAttachment(payload);
export const getConversationInfo = () => shared.getConversationInfo();
export const addEventListener = (
  eventName: 'onPresentationStyleChange',
  listener: (style: PresentationStyle) => void
) => shared.addEventListener(eventName, listener);
