package app.obey.ui.settings

import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import java.time.LocalDate
import java.time.temporal.ChronoUnit

        dates.any { it.label == "Collaring" && runCatching { LocalDate.parse(it.date) <= today }.getOrDefault(false) }

/** Days until [date] next comes round from [today] (0 = today); Feb 29 falls on Feb 28 in other years. */
fun daysUntilNext(date: LocalDate, today: LocalDate): Long {
    if (date > today) return ChronoUnit.DAYS.between(today, date)
    var next = date.withYear(today.year)
    if (next < today) next = date.withYear(today.year + 1)
    return ChronoUnit.DAYS.between(today, next)
}

