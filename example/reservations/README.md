# Workshop bookings

Call availableSeats(capacity, date, bookings) to see how many more people can book a date. A booking is a record like this one.

```json
{"date":"2026-10-02","seats":2,"status":"confirmed"}
```

Confirmed and pending reservations both hold seats. Cancelled reservations remain on file. A session can be overbooked but availability never goes below zero.
