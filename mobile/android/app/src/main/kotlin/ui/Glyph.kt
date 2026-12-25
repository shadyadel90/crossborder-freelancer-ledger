package app.keepside.ui

/** Lucide icons (ISC licence), as the paths of their 24 by 24 drawings, with a bar between two paths. The ones that point somewhere turn round in Arabic. */
enum class Glyph(val path: String, val mirrored: Boolean = false) {
    Back("m12 19-7-7 7-7|M19 12H5", mirrored = true),
    Next("m9 18 6-6-6-6", mirrored = true),
    Check("M20 6 9 17l-5-5"),
    Warn("m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3|M12 9v4|M12 17h.01"),
    Home("M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8|M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"),
    Book("M12 5v16|M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z"),
    Dates("M8 2v3|M16 2v3|M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2z|M3 9h18"),
    Person("M7 8a5 5 0 1 0 10 0a5 5 0 1 0 -10 0|M20 21a8 8 0 0 0-16 0"),
    Share("M15 5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0|M3 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0|M15 19a3 3 0 1 0 6 0a3 3 0 1 0 -6 0|M8.59 13.51L15.42 17.49|M15.41 6.51L8.59 10.49"),
    Paper("M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z|M14 2v5a1 1 0 0 0 1 1h5|M10 9H8|M16 13H8|M16 17H8"),
    Plus("M5 12h14|M12 5v14"),
    Minus("M5 12h14"),
    Offline("M12 20h.01|M8.5 16.429a5 5 0 0 1 7 0|M5 12.859a10 10 0 0 1 5.17-2.69|M19 12.859a10 10 0 0 0-2.007-1.523|M2 8.82a15 15 0 0 1 4.177-2.643|M22 8.82a15 15 0 0 0-11.288-3.764|m2 2 20 20"),
    Lock("M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2z|M7 11V7a5 5 0 0 1 10 0v4"),
}
