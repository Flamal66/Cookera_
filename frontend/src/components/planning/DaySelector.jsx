import './DaySelector.css'


function DaySelector({selectedDay, onSelect, weekdays}) {

    const initials = [
        "L",
        "M",
        "M",
        "J",
        "V",
        "S",
        "D"
    ]

    const days = weekdays.map((date, index) => (
        {initial: initials[index], dateInfo: date}
    ));

    return (
        <div className="day-selector">
            {days.map((day) => (
            <button
                key={day.dateInfo.toISOString()}
                className={`day-button ${selectedDay.getTime() === day.dateInfo.getTime() ? "active" : ""}`}
                onClick={() => onSelect(day.dateInfo)}
            >
                <p>{day.initial}</p>
                <p>{day.dateInfo.getDate()}</p>
            </button>  
            ))}
        </div>
    )
}

export default DaySelector;