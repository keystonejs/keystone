---
title: "Calendar Day"
description: "A reference of Keystone's calendarday field type, configuration and options."
---

A `calendarDay` field represents a date value only in ISO8601 format.

On PostgreSQL and MySQL this is represented with the native date type.
On SQLite this is represented as a string.

{% api symbol="@keystone-6/core/fields#calendarDay" /%}

{% api symbol="@keystone-6/core/fields#CalendarDayFieldConfig" /%}

{% playground example="calendarday" adminPath="/events" liveCollapsed=true /%}
