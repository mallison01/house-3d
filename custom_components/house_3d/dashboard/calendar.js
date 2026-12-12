// The Calendar screen: month view and what is coming up, with each calendar on its own switch.
const OFF_BY_DEFAULT = ['calendar.workday_sensor_calendar', 'calendar.llm_vision_timeline'];
const calName = c => c.name.includes('@') ? 'My Calendar' : c.name;
const dayOf = v => v.length === 10 ? new Date(v + 'T00:00:00') : new Date(v);
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const clockText = timeText;

function calendarPage(page) {
  // a calendar named after an e-mail address is the owner's personal one: it is left off (Setup > Calendars can list more to leave off)
  const cals = (snap.calendars || []).filter(c => !c.name.includes('@') && !(CONFIG.calendarHide || []).includes(c.id)).map((c, i) => ({...c, color: SERIES[i % SERIES.length], source: c}));
  layout.calHidden ||= OFF_BY_DEFAULT;
  const now = new Date();
  let month = new Date(now.getFullYear(), now.getMonth(), 1), picked = null;
  const events = () => cals.filter(c => !layout.calHidden.includes(c.id)).flatMap(c => c.source.events.map(e => {
    const start = dayOf(e.start);
    let end = dayOf(e.end || e.start);
    if (e.allDay) end = new Date(end - 1);                      // all-day events end at the start of the next day
    return {...e, calendar: c, from: start, to: end < start ? start : end};
  })).sort((a, b) => a.from - b.from);
  const on = (list, day) => {
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    return list.filter(e => e.from < next && e.to >= day);
  };
  const details = e => sheet(e.title, el('p', {textContent: e.allDay
    ? `${e.from.toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'})}${sameDay(e.from, e.to) ? ', all day' : ' to ' + e.to.toLocaleDateString('en-US', {month: 'long', day: 'numeric'})}`
    : `${e.from.toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'})}, ${clockText(e.from)} to ${clockText(e.to)}`}),
    e.where ? el('p', {textContent: '📍 ' + e.where}) : null, e.notes ? el('p', {className: 'notes', textContent: e.notes}) : null,
    el('p', {textContent: calName(e.calendar)}));
  const item = e => {
    const b = el('button', {className: 'event', onclick: () => details(e)},
      el('span', {textContent: e.allDay ? 'All day' : clockText(e.from)}), el('b', {textContent: e.title}), el('small', {textContent: calName(e.calendar)}));
    b.style.borderLeftColor = e.calendar.color;
    return b;
  };
  const addEvent = () => {
    const title = el('input', {placeholder: 'Title'}), date = el('input', {type: 'date', value: (picked || now).toLocaleDateString('en-CA')});
    const time = el('input', {type: 'time'});
    const which = el('select', {}, ...cals.filter(c => !OFF_BY_DEFAULT.includes(c.id)).map(c => el('option', {value: c.id, textContent: calName(c)})));
    const box_ = sheet('Add Event', el('div', {className: 'form'}, title, date, time, which, button('Add', () => {
      if (!title.value.trim() || !date.value) return;
      const start = time.value ? `${date.value}T${time.value}` : date.value;
      const end = time.value ? start : new Date(dayOf(date.value).getTime() + 864e5).toLocaleDateString('en-CA');
      cals.find(c => c.id === which.value).source.events.push({title: title.value.trim(), start, end, allDay: !time.value});
      box_.remove(); draw();
    }, true, 'big')), el('p', {textContent: 'Leave the time empty for an all-day event. In this mockup it is not sent to your calendar.'}));
  };

  const draw = () => {
    const list = events();
    const lead = (month.getDay() - CONFIG.time.firstDay + 7) % 7;                    // days of the last month shown before the 1st
    const first = new Date(month.getFullYear(), month.getMonth(), 1 - lead);
    const days = Array.from({length: 42}, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i));
    const grid = el('div', {className: 'month'}, ...['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i, all) => all[(i + CONFIG.time.firstDay) % 7]).map(d => el('span', {className: 'dow', textContent: d})),
      ...days.map(day => {
        const mine = on(list, day);
        const cell = el('button', {className: ['day', day.getMonth() !== month.getMonth() && 'other', sameDay(day, now) && 'today', picked && sameDay(day, picked) && 'on'].filter(Boolean).join(' '),
          onclick: () => { picked = day; draw(); }}, el('b', {textContent: day.getDate()}),
          ...mine.slice(0, 3).map(e => { const s = el('span', {textContent: e.title}); s.style.borderLeftColor = e.calendar.color; return s; }),
          mine.length > 3 ? el('small', {textContent: `+${mine.length - 3} more`}) : null);
        return cell;
      }));
    const coming = picked ? on(list, picked) : list.filter(e => e.to >= new Date(now.getFullYear(), now.getMonth(), now.getDate())).slice(0, 25);
    let last = '';
    const agenda = el('div', {className: 'panel agenda'},
      el('h3', {textContent: picked ? picked.toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'}) : 'Coming Up'}),
      picked ? button('Show Coming Up', () => { picked = null; draw(); }) : null,
      ...coming.flatMap(e => {
        const label = (e.from < now && e.to >= now ? now : e.from).toLocaleDateString('en-US', {weekday: 'short', month: 'short', day: 'numeric'});
        const head = !picked && label !== last ? el('h4', {textContent: label}) : null;
        last = label;
        return [head, item(e)].filter(Boolean);
      }),
      coming.length ? null : el('small', {textContent: 'Nothing scheduled.'}));
    const move = by => () => { month = new Date(month.getFullYear(), month.getMonth() + by, 1); picked = null; draw(); };
    page.replaceChildren(el('div', {className: 'calpage'},
      el('div', {className: 'calmain'},
        el('div', {className: 'calhead'}, button('‹', move(-1)), el('h3', {textContent: month.toLocaleDateString('en-US', {month: 'long', year: 'numeric'})}), button('›', move(1)),
          button('Today', () => { month = new Date(now.getFullYear(), now.getMonth(), 1); picked = now; draw(); }), button('+ Add Event', addEvent)),
        el('div', {className: 'calpick'}, ...cals.map(c => {
          const shown = !layout.calHidden.includes(c.id);
          const b = button(calName(c), () => { layout.calHidden = shown ? [...layout.calHidden, c.id] : layout.calHidden.filter(i => i !== c.id); saveLayout(); draw(); }, shown);
          b.style.borderBottomColor = c.color;
          return b;
        })),
        grid),
      agenda));
  };
  draw();
}
