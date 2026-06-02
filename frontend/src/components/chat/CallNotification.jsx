import { useEffect } from 'react';
import { useCallStore } from '../../store/useCallStore.js';

const CallNotification = () => {
  const { incomingCall, acceptCall, rejectCall } = useCallStore();

  useEffect(() => {
    // Only request permission if we have an incoming call and haven't asked yet
    if (incomingCall && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, [incomingCall]);

  useEffect(() => {
    let notification = null;

    const handleVisibilityChange = () => {
      // If the document is hidden and we have a ringing incoming call
      if (document.hidden && incomingCall && Notification.permission === 'granted') {
        const callerName = incomingCall.caller?.username || 'Someone';
        
        notification = new Notification(`Incoming Call from ${callerName}`, {
          body: `Incoming ${incomingCall.type === 'VIDEO' ? 'Video' : 'Audio'} Call`,
          icon: incomingCall.caller?.avatarUrl || '/default-avatar.png',
          requireInteraction: true,
          tag: 'incoming_call',
        });

        // Browsers handle notification clicks differently.
        // We focus the window when clicked.
        notification.onclick = () => {
          window.focus();
          notification.close();
        };
      } else if (!document.hidden && notification) {
        // If user comes back to the tab, close the OS notification
        notification.close();
      }
    };

    // Attach listener
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Initial check in case it was already hidden when call arrived
    if (document.hidden && incomingCall) {
      handleVisibilityChange();
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (notification) {
        notification.close();
      }
    };
  }, [incomingCall]);

  // This component doesn't render anything in the DOM
  return null;
};

export default CallNotification;
