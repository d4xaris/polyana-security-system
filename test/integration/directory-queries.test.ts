import { afterAll, beforeEach, expect, test } from "bun:test";
import { prisma } from "#app/db";
import {
  getEmployeeWorkload,
  listEmployeesWithoutIncidents,
  searchEmployees,
} from "#app/services/employee-queries";
import { FacultyNotFoundError } from "#app/services/faculty/errors";
import { listFacultyGroups } from "#app/services/faculty/service";
import { createIncidentFixtures, INCIDENT_DATE } from "../fixtures/incidents";
import { createGroupWithFaculty } from "../fixtures/students";
import { resetDb } from "../support/db";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

function addEmployee(fullName: string, phone: string) {
  return prisma.security_employee.create({
    data: { full_name: fullName, phone, position: "Тестова посада" },
  });
}

test("пошук стабільно розбиває однакові ПІБ на сторінки і зберігає total", async () => {
  const first = await addEmployee("Тестовий працівник", "001");
  const second = await addEmployee("Тестовий працівник", "002");
  await addEmployee("Тестовий адміністратор", "003");

  expect(
    (await searchEmployees("працівник", { limit: 1 })).items,
  ).toMatchObject([{ employee_id: first.employee_id }]);
  expect(await searchEmployees(" працівник ", { limit: 1, offset: 1 })).toEqual(
    {
      items: [
        {
          employee_id: second.employee_id,
          full_name: second.full_name,
          position: second.position,
        },
      ],
      total: 2,
      limit: 1,
      offset: 1,
    },
  );
  expect(await searchEmployees("працівник", { offset: 2 })).toMatchObject({
    items: [],
    total: 2,
  });
});

test("пошук трактує спецсимволи LIKE буквально", async () => {
  const literal = await addEmployee("Тестовий працівник %_!", "001");
  await addEmployee("Тестовий працівник АБ!", "002");
  const backslash = await addEmployee("Тестовий працівник \\резерв", "003");

  expect(
    (await searchEmployees("%_!")).items.map((row) => row.employee_id),
  ).toEqual([literal.employee_id]);
  expect(
    (await searchEmployees("\\")).items.map((row) => row.employee_id),
  ).toEqual([backslash.employee_id]);
});

test("сортує тільки групи потрібного факультету й розрізняє порожній і відсутній факультет", async () => {
  const later = await createGroupWithFaculty("ТЕСТ-02", "Тестовий факультет 1");
  const other = await createGroupWithFaculty("ТЕСТ-03", "Тестовий факультет 2");
  const earlier = await prisma.student_group.create({
    data: { name: "ТЕСТ-01", faculty_id: later.faculty_id },
  });
  const empty = await prisma.faculty.create({
    data: { name: "Тестовий факультет 3" },
  });

  expect(await listFacultyGroups(later.faculty_id)).toEqual([earlier, later]);
  expect(await listFacultyGroups(other.faculty_id)).toEqual([other]);
  expect(await listFacultyGroups(empty.faculty_id)).toEqual([]);
  await expect(listFacultyGroups(999)).rejects.toBeInstanceOf(
    FacultyNotFoundError,
  );
});

test("включає в середнє працівника з нулем інцидентів, навіть якщо він автор коментаря", async () => {
  const { visit, employee, type, open } = await createIncidentFixtures();
  const commenter = await addEmployee("Інший тестовий працівник", "001");
  const data = {
    visit_id: visit.visit_id,
    employee_id: employee.employee_id,
    type_id: type.type_id,
    status_id: open.status_id,
    severity: "Високий",
    occurred_at: INCIDENT_DATE,
  };
  const incident = await prisma.incident.create({ data });
  await prisma.incident.create({ data });
  await prisma.incident_comment.create({
    data: {
      incident_id: incident.incident_id,
      employee_id: commenter.employee_id,
      text: "Тестовий коментар",
    },
  });

  expect(await getEmployeeWorkload()).toMatchObject([
    {
      employee_id: employee.employee_id,
      incident_count: 2,
      average_incident_count: 1,
      difference_from_average: 1,
    },
    {
      employee_id: commenter.employee_id,
      incident_count: 0,
      average_incident_count: 1,
      difference_from_average: -1,
    },
  ]);
  expect(await listEmployeesWithoutIncidents()).toEqual([
    {
      employee_id: commenter.employee_id,
      full_name: commenter.full_name,
      position: commenter.position,
    },
  ]);
});
