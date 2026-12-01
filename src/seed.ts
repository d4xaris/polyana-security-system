import { prisma } from "./db";

const d = (s: string) => new Date(`${s}Z`);

async function main() {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE incident_comment, incident_participant, incident, visit,
       student, student_group, faculty, security_employee,
       incident_type, incident_status, participant_role
     RESTART IDENTITY CASCADE`,
  );

  await prisma.incident_status.createMany({
    data: [{ name: "Новий" }, { name: "У процесі" }, { name: "Опрацьовано" }],
  });
  await prisma.participant_role.createMany({
    data: [{ name: "Порушник" }, { name: "Постраждалий" }, { name: "Свідок" }],
  });
  await prisma.incident_type.createMany({
    data: [
      "Конфлікт між відвідувачами",
      "Пошкодження майна",
      "Купівля алкоголю неповнолітнім",
      "Порушення громадського порядку",
      "Травма або нещасний випадок",
      "Вішання тєлєжок на дерева",
      "Розведення відкритого вогню",
      "Засмічення території",
    ].map((name) => ({ name })),
  });
  await prisma.security_employee.createMany({
    data: [
      {
        full_name: "Сергієнко Анатолій Михайлович",
        position: "Охоронець",
        phone: "+380501234501",
      },
      {
        full_name: "Шемсединов Тимур Гафарович",
        position: "Охоронець",
        phone: "+380671234502",
      },
      {
        full_name: "Нечай Дмитро Олександрович",
        position: "Охоронець",
        phone: "+380931234503",
      },
      {
        full_name: "Павленков Володимир Володимирович",
        position: "Охоронець",
        phone: "+380631234504",
      },
      {
        full_name: "Марковський Олександр Петрович",
        position: "Начальник служби безпеки",
        phone: "+380501234505",
      },
    ],
  });

  await prisma.faculty.createMany({
    data: [{ name: "ФІОТ" }, { name: "ФПМ" }],
  });
  await prisma.student_group.createMany({
    data: [
      { name: "Група 52", faculty_id: 1 },
      { name: "Група 55", faculty_id: 1 },
      { name: "Група 61", faculty_id: 2 },
    ],
  });

  const students: [number, string][] = [
    [1, "Кізіленков Роман Федорович"],
    [1, "Кондратюк Олександра Вікторівна"],
    [1, "Марчук Олег Олександрович"],
    [1, "Подгорний Єгор Анатолійович"],
    [1, "Пращук Данило Павлович"],
    [1, "Руднікова Вероніка Олексіївна"],
    [1, "Савченко Платон Володимирович"],
    [1, "Семенюк Ліліана Валентинівна"],
    [1, "Соколович Марко Юрійович"],
    [1, "Спано Андрій Олександрович"],
    [1, "Яхновська Катерина Олександрівна"],
    [2, "Стеблевець Олександр Олександрович"],
    [3, "Коваленко Ірина Петрівна"],
    [3, "Бондаренко Максим Сергійович"],
    [3, "Ткаченко Софія Андріївна"],
  ];
  await prisma.student.createMany({
    data: students.map(([group_id, full_name]) => ({ group_id, full_name })),
  });

  // [student_id, visit_type, started_at, ended_at]
  const visits: [number, string, string, string | null][] = [
    [1, "Відпочинок", "2026-10-05T14:00:00", "2026-10-05T16:30:00"],
    [2, "Відпочинок", "2026-10-05T15:00:00", "2026-10-05T17:00:00"],
    [3, "Відпочинок", "2026-10-05T15:10:00", "2026-10-05T17:00:00"],
    [4, "Відпочинок", "2026-10-06T13:00:00", "2026-10-06T15:30:00"],
    [5, "Відпочинок", "2026-10-07T16:00:00", "2026-10-07T17:00:00"],
    [6, "Відпочинок", "2026-10-08T17:30:00", "2026-10-08T20:00:00"],
    [7, "Відпочинок", "2026-10-08T17:40:00", "2026-10-08T19:50:00"],
    [8, "Культурний захід", "2026-10-09T12:00:00", "2026-10-09T15:00:00"],
    [9, "Відпочинок", "2026-10-10T18:00:00", "2026-10-10T21:00:00"],
    [10, "Відпочинок", "2026-10-10T18:10:00", "2026-10-10T20:30:00"],
    [11, "Культурний захід", "2026-10-11T15:00:00", "2026-10-11T16:20:00"],
    [12, "Відпочинок", "2026-10-12T12:30:00", null],
    [13, "Відпочинок", "2026-10-14T14:00:00", "2026-10-14T16:00:00"],
    [14, "Культурний захід", "2026-11-03T12:00:00", "2026-11-03T14:30:00"],
    [15, "Відпочинок", "2026-11-04T15:00:00", "2026-11-04T16:45:00"],
    [1, "Відпочинок", "2026-11-05T14:00:00", "2026-11-05T16:00:00"],
    [3, "Відпочинок", "2026-11-05T14:10:00", "2026-11-05T15:50:00"],
    [13, "Відпочинок", "2026-11-10T13:00:00", "2026-11-10T15:00:00"],
    [9, "Культурний захід", "2026-11-12T17:00:00", "2026-11-12T19:30:00"],
  ];
  await prisma.visit.createMany({
    data: visits.map(([student_id, visit_type, s, e]) => ({
      student_id,
      visit_type,
      started_at: d(s),
      ended_at: e ? d(e) : null,
    })),
  });

  // [visit_id, type_id, employee_id, status_id, occurred_at, severity, resolved_at]
  const incidents: [
    number,
    number,
    number,
    number,
    string,
    string,
    string | null,
  ][] = [
    [2, 1, 1, 3, "2026-10-05T15:40:00", "Середній", "2026-10-05T18:00:00"],
    [4, 8, 2, 3, "2026-10-06T15:20:00", "Низький", "2026-10-06T17:00:00"],
    [5, 5, 3, 3, "2026-10-07T16:30:00", "Середній", "2026-10-07T18:00:00"],
    [6, 3, 4, 2, "2026-10-08T18:30:00", "Високий", null],
    [8, 4, 1, 2, "2026-10-09T13:15:00", "Низький", null],
    [9, 7, 5, 1, "2026-10-10T19:00:00", "Високий", null],
    [12, 2, 2, 1, "2026-10-12T13:00:00", "Середній", null],
  ];
  await prisma.incident.createMany({
    data: incidents.map(
      ([visit_id, type_id, employee_id, status_id, o, severity, r]) => ({
        visit_id,
        type_id,
        employee_id,
        status_id,
        occurred_at: d(o),
        severity,
        resolved_at: r ? d(r) : null,
      }),
    ),
  });

  // [incident_id, visit_id, role_id]
  const participants: [number, number, number][] = [
    [1, 2, 1],
    [1, 3, 2],
    [2, 4, 1],
    [3, 5, 2],
    [4, 6, 1],
    [4, 7, 1],
    [5, 8, 1],
    [6, 9, 1],
    [6, 10, 3],
    [7, 12, 1],
  ];
  await prisma.incident_participant.createMany({
    data: participants.map(([incident_id, visit_id, role_id]) => ({
      incident_id,
      visit_id,
      role_id,
    })),
  });

  console.log("Seed готово:", {
    faculties: await prisma.faculty.count(),
    groups: await prisma.student_group.count(),
    students: await prisma.student.count(),
    visits: await prisma.visit.count(),
    incidents: await prisma.incident.count(),
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
