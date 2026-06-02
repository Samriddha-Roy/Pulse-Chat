import React from 'react';

const Avatar = ({ src, name = 'U', size = 'md', isOnline = false }) => {
  const sizeClasses = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-12 h-12 text-base',
    xl: 'w-16 h-16 text-lg',
  };

  const getInitials = (username) => {
    if (!username) return 'U';
    return username.charAt(0).toUpperCase();
  };

  return (
    <div className="relative inline-flex items-center justify-center select-none">
      {src ? (
        <img
          src={src}
          alt={name}
          className={`${sizeClasses[size] || sizeClasses.md} rounded-full object-cover border border-white/10`}
          onError={(e) => {
            e.target.style.display = 'none';
            e.target.nextSibling.style.display = 'flex';
          }}
        />
      ) : null}
      
      {/* Fallback initials if image fails or is null */}
      <div
        style={{ display: src ? 'none' : 'flex' }}
        className={`${sizeClasses[size] || sizeClasses.md} rounded-full items-center justify-center font-semibold bg-gradient-to-tr from-accentBlue/80 to-indigo-600/80 text-white border border-white/15`}
      >
        {getInitials(name)}
      </div>

      {/* Glowing Online Status Indicator */}
      {isOnline && (
        <span className="absolute bottom-0 right-0 block rounded-full bg-primaryGreen border-[1.5px] border-darkBg online-pulse w-3 h-3 shadow-neonGreen" />
      )}
    </div>
  );
};

export default Avatar;
