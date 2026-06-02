/**
 * Lightweight custom cookie-parsing middleware for Express.
 * Parses the incoming HTTP Request 'Cookie' header and populates `req.cookies` with an object map of key-value cookie pairs.
 */
export const cookieParser = (req, res, next) => {
  const cookies = {};
  const cookieHeader = req.headers.cookie;

  if (cookieHeader) {
    cookieHeader.split(';').forEach((cookie) => {
      const parts = cookie.split('=');
      const key = parts.shift().trim();
      const val = parts.join('=').trim();
      
      if (key) {
        try {
          // Decode URL-encoded cookie values
          cookies[key] = decodeURIComponent(val);
        } catch (e) {
          cookies[key] = val;
        }
      }
    });
  }

  req.cookies = cookies;
  next();
};
