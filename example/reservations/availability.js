// A workshop holds one session per date. Cancelled bookings remain in the log.
function availableSeats(capacity, date, bookings) {
  const booked = bookings
    .filter(booking => booking.date === date)
    .reduce((total, booking) => total + booking.seats, 0)
  return Math.max(0, capacity - booked)
}

module.exports = { availableSeats }
