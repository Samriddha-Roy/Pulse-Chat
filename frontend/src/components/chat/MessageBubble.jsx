import React from 'react';
import { Check, CheckCheck, FileText, Download, Sparkles, Globe } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore.js';
import { useChatStore } from '../../store/useChatStore.js';
import { useSmartReplyStore } from '../../store/useSmartReplyStore.js';
import { useTranslationStore } from '../../store/useTranslationStore.js';

const MessageBubble = React.memo(({ message, isGroup = false }) => {
  const currentUser = useAuthStore((state) => state.user);
  const selectedChat = useChatStore((state) => state.selectedChat);
  const selectedMessage = useSmartReplyStore((state) => state.selectedMessage);
  const setSelectedMessage = useSmartReplyStore((state) => state.setSelectedMessage);

  const preferredLanguage = useTranslationStore((state) => state.preferredLanguage);
  const messageTranslations = useTranslationStore((state) => state.messageTranslations);
  const activeTranslations = useTranslationStore((state) => state.activeTranslations);
  const translateSingleMessage = useTranslationStore((state) => state.translateSingleMessage);
  const toggleShowOriginal = useTranslationStore((state) => state.toggleShowOriginal);

  const langKey = preferredLanguage.toLowerCase().trim();
  const translatedText = messageTranslations[message.id]?.[langKey];
  const isShowingTranslation = !!(activeTranslations[message.id] && translatedText);

  const isSelf = message.senderId === currentUser?.id;
  const isSelected = selectedMessage?.id === message.id;

  const formatMessageTime = (timeString) => {
    if (!timeString) return '';
    const date = new Date(timeString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className={`flex w-full mb-2 group relative ${isSelf ? 'justify-end' : 'justify-start'}`}>
      
      {/* Visual Speech Bubble Card */}
      <div
        className={`max-w-[70%] rounded-2xl px-4 py-2 border shadow-sm relative animate-msg flex flex-col transition-all duration-300 ${
          isSelected
            ? 'bg-slate-950 text-white border-accentBlue shadow-[0_0_15px_rgba(0,180,216,0.35)] ring-1 ring-accentBlue/30'
            : isSelf
              ? 'bg-messageSent text-white/95 border-emerald-800/20 rounded-tr-none'
              : 'bg-messageRecv text-white/95 border-white/5 rounded-tl-none'
        }`}
      >
        {/* Group Sender Identity Annotation */}
        {!isSelf && isGroup && (
          <span className="text-xs font-bold text-accentBlue mb-1 leading-none select-none block">
            {message.sender?.username || 'Member'}
          </span>
        )}

        {/* Media Preview: Images */}
        {message.fileUrl && message.fileType?.startsWith('image/') && (
          <div className="mb-2 max-w-full overflow-hidden rounded-xl border border-white/5 hover:scale-[1.01] transition-transform duration-200 cursor-pointer">
            <img 
              src={message.fileUrl} 
              alt={message.fileName || 'Uploaded image'} 
              className="max-h-[300px] w-full object-cover select-none"
              onClick={() => window.open(message.fileUrl, '_blank')}
            />
          </div>
        )}

        {/* Media Preview: Videos */}
        {message.fileUrl && message.fileType?.startsWith('video/') && (
          <div className="mb-2 max-w-full overflow-hidden rounded-xl border border-white/5 bg-black/40">
            <video 
              src={message.fileUrl} 
              controls 
              className="max-h-[300px] w-full object-contain"
            />
          </div>
        )}

        {/* Media Preview: Files & Archives */}
        {message.fileUrl && !message.fileType?.startsWith('image/') && !message.fileType?.startsWith('video/') && (
          <a 
            href={message.fileUrl} 
            target="_blank" 
            rel="noopener noreferrer"
            download={message.fileName}
            className="mb-2 flex items-center gap-3 p-3 rounded-xl bg-black/20 hover:bg-black/35 border border-white/5 hover:border-white/10 transition-all duration-150 group max-w-sm"
          >
            <div className="w-10 h-10 rounded-lg bg-slate-900 border border-white/5 flex items-center justify-center text-accentBlue group-hover:scale-105 transition-transform shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-white/95 truncate group-hover:text-accentBlue transition-colors">{message.fileName}</p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {message.fileSize ? `${(message.fileSize / 1024 / 1024).toFixed(2)} MB` : 'Unknown size'}
              </p>
            </div>
            <div className="p-1.5 rounded-lg bg-white/5 text-slate-400 group-hover:text-white group-hover:bg-accentBlue transition-all shrink-0">
              <Download className="w-4 h-4" />
            </div>
          </a>
        )}

        {/* Message String content */}
        {message.content && (
          <div className="flex flex-col gap-1 pr-8">
            <p className="text-sm break-words whitespace-pre-wrap leading-relaxed">
              {isShowingTranslation ? translatedText : message.content}
            </p>
            {isShowingTranslation && (
              <span className="text-[9px] font-semibold text-accentBlue/90 uppercase tracking-wider flex items-center gap-1 select-none leading-none mt-1 animate-msg">
                <Globe className="w-2.5 h-2.5" />
                Translated to {preferredLanguage}
              </span>
            )}
          </div>
        )}

        {/* Info panel: time + receipts status ticks */}
        <div className="flex items-center gap-1 justify-end mt-1 text-[10px] text-slate-400 select-none">
          <span>{formatMessageTime(message.createdAt)}</span>
          
          {/* Double tick receipts for message sent by self */}
          {isSelf && (
            <span className="ml-1 leading-none">
              {message.isRead ? (
                <CheckCheck className="w-3.5 h-3.5 text-accentBlue drop-shadow-neonBlue" />
              ) : (() => {
                // Determine if any other participant is online (delivered state)
                const otherParticipants = selectedChat?.participants?.filter((p) => p.user.id !== currentUser?.id) || [];
                const isAnyOtherOnline = otherParticipants.some((p) => p.user.isOnline);
                if (isAnyOtherOnline) {
                  return <CheckCheck className="w-3.5 h-3.5 text-slate-400" />;
                } else {
                  return <Check className="w-3.5 h-3.5 text-slate-500" />;
                }
              })()}
            </span>
          )}
        </div>
      </div>

      {/* Hover action tools */}
      {message.content && (
        <div className={`absolute top-1/2 -translate-y-1/2 z-20 opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-center gap-1.5 ${
          isSelf ? 'right-[71.5%] mr-2 flex-row-reverse' : 'left-[71.5%] ml-2'
        }`}>
          {/* Smart Reply Selector */}
          <button
            type="button"
            onClick={() => setSelectedMessage(isSelected ? null : message)}
            title={isSelected ? "Deselect message" : "AI Smart Reply"}
            className={`p-1.5 rounded-lg border backdrop-blur-sm transition-all duration-150 hover:scale-110 active:scale-95 flex items-center justify-center shrink-0 ${
              isSelected
                ? 'bg-amber-500/20 border-amber-500/30 text-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.25)]'
                : 'bg-slate-900/70 border-white/5 text-amber-400 hover:text-amber-300 hover:bg-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>

          {/* AI Message Translator Toggle */}
          <button
            type="button"
            onClick={() => {
              if (translatedText) {
                toggleShowOriginal(message.id);
              } else {
                translateSingleMessage(message.id);
              }
            }}
            title={isShowingTranslation ? "Show Original" : `Translate to ${preferredLanguage}`}
            className={`p-1.5 rounded-lg border backdrop-blur-sm transition-all duration-150 hover:scale-110 active:scale-95 flex items-center justify-center shrink-0 ${
              isShowingTranslation
                ? 'bg-accentBlue/20 border-accentBlue/30 text-accentBlue shadow-[0_0_10px_rgba(0,180,216,0.25)] animate-pulse'
                : 'bg-slate-900/70 border-white/5 text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

    </div>
  );
}, (prevProps, nextProps) => {
  // Only skip re-render if key properties match
  return (
    prevProps.message.id === nextProps.message.id &&
    prevProps.message.isRead === nextProps.message.isRead &&
    prevProps.message.content === nextProps.message.content &&
    prevProps.message.fileUrl === nextProps.message.fileUrl &&
    prevProps.isGroup === nextProps.isGroup
  );
});

export default MessageBubble;
