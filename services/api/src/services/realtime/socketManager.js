let ioInstance = null;

export function initSocketManager(io) {
  ioInstance = io;
  io.on("connection", (socket) => {
    socket.on("join:authority", () => {
      socket.join("authority:live");
    });
    socket.on("join:tourist", (userId) => {
      if (userId) socket.join(`tourist:${userId}`);
    });
  });
}

export function emitAuthorityEvent(eventName, payload) {
  if (ioInstance) {
    ioInstance.to("authority:live").emit(eventName, payload);
  }
}

export function emitTouristEvent(userId, eventName, payload) {
  if (ioInstance) {
    ioInstance.to(`tourist:${userId}`).emit(eventName, payload);
  }
}
