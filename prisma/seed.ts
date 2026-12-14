import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import {
  ensurePermissionCatalog,
  ensureSuperadminSidebar,
  provisionTenantDefaults,
} from "../src/lib/tenant-bootstrap";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding Sync360 multi-tenant database...");

  const passwordHash = await bcrypt.hash("12345678", 10);

  // 1. Ensure Global Permission Catalog & Superadmin Sidebar
  const allPerms = await ensurePermissionCatalog(prisma, null);
  await ensureSuperadminSidebar(prisma, null);

  // 2. Seed Global Superadmin Role
  let superadminRole = await prisma.role.findFirst({
    where: { tenant_id: null, slug: "superadmin" },
  });
  if (!superadminRole) {
    superadminRole = await prisma.role.create({
      data: {
        tenant_id: null,
        name: "Superadmin",
        slug: "superadmin",
        portal_type: "SUPERADMIN",
        is_system: true,
        description: "Global platform owner role",
        status: 1,
      },
    });
  }

  for (const perm of allPerms.filter((p) => p.portal_scope === "SUPERADMIN")) {
    await prisma.rolePermission.upsert({
      where: {
        role_id_permission_id: {
          role_id: superadminRole.id,
          permission_id: perm.id,
        },
      },
      update: { status: 1 },
      create: {
        role_id: superadminRole.id,
        permission_id: perm.id,
        status: 1,
      },
    });
  }

  // 3. Seed Superadmin User (sahal@gmail.com / 12345678)
  let superadmin = await prisma.user.findFirst({
    where: { tenant_id: null, email: "sahal@gmail.com" },
  });
  if (!superadmin) {
    superadmin = await prisma.user.create({
      data: {
        tenant_id: null,
        email: "sahal@gmail.com",
        password_hash: passwordHash,
        full_name: "Sahal (Superadmin)",
        phone: "+1-555-0100",
        is_superadmin: true,
        status: 1,
      },
    });
  } else {
    superadmin = await prisma.user.update({
      where: { id: superadmin.id },
      data: {
        password_hash: passwordHash,
        is_superadmin: true,
        status: 1,
      },
    });
  }

  await prisma.userRole.upsert({
    where: {
      user_id_role_id: {
        user_id: superadmin.id,
        role_id: superadminRole.id,
      },
    },
    update: { status: 1 },
    create: {
      user_id: superadmin.id,
      role_id: superadminRole.id,
      tenant_id: null,
      status: 1,
      created_by: superadmin.id,
      updated_by: superadmin.id,
    },
  });

  // 4. Seed Demo Tenant: Apex Sports Academy (slug: apex-academy)
  let tenant = await prisma.tenant.findUnique({
    where: { slug: "apex-academy" },
  });
  if (!tenant) {
    tenant = await prisma.tenant.create({
      data: {
        name: "Apex Sports Academy",
        slug: "apex-academy",
        email: "info@apexacademy.com",
        phone: "+1-416-555-0199",
        address: "100 Olympic Way",
        city: "Toronto",
        state: "Ontario",
        country: "Canada",
        timezone: "America/Toronto",
        currency: "CAD",
        subscription_plan: "ENTERPRISE",
        max_users: 1000,
        status: 1,
        created_by: superadmin.id,
        updated_by: superadmin.id,
      },
    });
  }

  const roles = await provisionTenantDefaults(prisma, tenant.id, superadmin.id);

  // 5. Seed Company Admin User (admin@apex.com / 12345678)
  const adminUser = await prisma.user.upsert({
    where: {
      tenant_id_email: { tenant_id: tenant.id, email: "admin@apex.com" },
    },
    update: { status: 1 },
    create: {
      tenant_id: tenant.id,
      email: "admin@apex.com",
      password_hash: passwordHash,
      full_name: "Alex Morgan (Academy Admin)",
      phone: "+1-416-555-0101",
      status: 1,
      created_by: superadmin.id,
      updated_by: superadmin.id,
    },
  });

  await prisma.userRole.upsert({
    where: {
      user_id_role_id: { user_id: adminUser.id, role_id: roles.ADMIN },
    },
    update: { status: 1 },
    create: {
      user_id: adminUser.id,
      role_id: roles.ADMIN,
      tenant_id: tenant.id,
      status: 1,
      created_by: superadmin.id,
      updated_by: superadmin.id,
    },
  });

  // 6. Seed Multi-Role Coach User (coach@apex.com / 12345678 — has BOTH COACH & ADMIN access to test role selection!)
  const coachUser = await prisma.user.upsert({
    where: {
      tenant_id_email: { tenant_id: tenant.id, email: "coach@apex.com" },
    },
    update: { status: 1 },
    create: {
      tenant_id: tenant.id,
      email: "coach@apex.com",
      password_hash: passwordHash,
      full_name: "Marcus Silva",
      phone: "+1-416-555-0102",
      status: 1,
      created_by: adminUser.id,
      updated_by: adminUser.id,
    },
  });

  await prisma.userRole.upsert({
    where: {
      user_id_role_id: { user_id: coachUser.id, role_id: roles.COACH },
    },
    update: { status: 1 },
    create: {
      user_id: coachUser.id,
      role_id: roles.COACH,
      tenant_id: tenant.id,
      status: 1,
      created_by: adminUser.id,
      updated_by: adminUser.id,
    },
  });

  // Also give coach@apex.com ADMIN role so multi-role selection flow can be tested immediately
  await prisma.userRole.upsert({
    where: {
      user_id_role_id: { user_id: coachUser.id, role_id: roles.ADMIN },
    },
    update: { status: 1 },
    create: {
      user_id: coachUser.id,
      role_id: roles.ADMIN,
      tenant_id: tenant.id,
      status: 1,
      created_by: adminUser.id,
      updated_by: adminUser.id,
    },
  });

  const coachProfile = await prisma.coach.upsert({
    where: {
      tenant_id_email: { tenant_id: tenant.id, email: "coach@apex.com" },
    },
    update: { status: 1 },
    create: {
      tenant_id: tenant.id,
      user_id: coachUser.id,
      coach_name: "Marcus Silva",
      email: "coach@apex.com",
      contact_no: "+1-416-555-0102",
      gender: "Male",
      address: "42 Turf Avenue",
      city: "Toronto",
      category: ["Football", "Futsal"],
      certifications: ["UEFA A License", "Sports First Aid"],
      languages: ["English", "Portuguese", "Spanish"],
      specialisations: ["Youth Tactical Development", "Striker Finishing"],
      salary_mode: "PER_CLASS",
      salary_amount: 85,
      status: 1,
      created_by: adminUser.id,
      updated_by: adminUser.id,
    },
  });

  // 7. Seed Student User (student@apex.com / 12345678)
  const studentUser = await prisma.user.upsert({
    where: {
      tenant_id_email: { tenant_id: tenant.id, email: "student@apex.com" },
    },
    update: { status: 1 },
    create: {
      tenant_id: tenant.id,
      email: "student@apex.com",
      password_hash: passwordHash,
      full_name: "Liam Carter",
      phone: "+1-416-555-0103",
      status: 1,
      created_by: adminUser.id,
      updated_by: adminUser.id,
    },
  });

  await prisma.userRole.upsert({
    where: {
      user_id_role_id: { user_id: studentUser.id, role_id: roles.STUDENT },
    },
    update: { status: 1 },
    create: {
      user_id: studentUser.id,
      role_id: roles.STUDENT,
      tenant_id: tenant.id,
      status: 1,
      created_by: adminUser.id,
      updated_by: adminUser.id,
    },
  });

  const studentProfile = await prisma.student.upsert({
    where: {
      tenant_id_email: { tenant_id: tenant.id, email: "student@apex.com" },
    },
    update: { status: 1 },
    create: {
      tenant_id: tenant.id,
      user_id: studentUser.id,
      std_name: "Liam Carter",
      email: "student@apex.com",
      contact_no: "+1-416-555-0103",
      gender: "Male",
      dob: new Date("2012-05-14T00:00:00Z"),
      address: "88 Maple Grove",
      city: "Toronto",
      state: "Ontario",
      country: "Canada",
      status: 1,
      created_by: adminUser.id,
      updated_by: adminUser.id,
    },
  });

  // 8. Seed Parent User (parent@apex.com / 12345678)
  const parentUser = await prisma.user.upsert({
    where: {
      tenant_id_email: { tenant_id: tenant.id, email: "parent@apex.com" },
    },
    update: { status: 1 },
    create: {
      tenant_id: tenant.id,
      email: "parent@apex.com",
      password_hash: passwordHash,
      full_name: "Elena Carter",
      phone: "+1-416-555-0104",
      status: 1,
      created_by: adminUser.id,
      updated_by: adminUser.id,
    },
  });

  await prisma.userRole.upsert({
    where: {
      user_id_role_id: { user_id: parentUser.id, role_id: roles.PARENT },
    },
    update: { status: 1 },
    create: {
      user_id: parentUser.id,
      role_id: roles.PARENT,
      tenant_id: tenant.id,
      status: 1,
      created_by: adminUser.id,
      updated_by: adminUser.id,
    },
  });

  const parentProfile = await prisma.parent.upsert({
    where: {
      tenant_id_email: { tenant_id: tenant.id, email: "parent@apex.com" },
    },
    update: { status: 1 },
    create: {
      tenant_id: tenant.id,
      user_id: parentUser.id,
      name: "Elena Carter",
      email: "parent@apex.com",
      contact_no: "+1-416-555-0104",
      gender: "Female",
      address: "88 Maple Grove, Toronto",
      status: 1,
      created_by: adminUser.id,
      updated_by: adminUser.id,
    },
  });

  await prisma.parentStudent.upsert({
    where: {
      parent_id_student_id: {
        parent_id: parentProfile.id,
        student_id: studentProfile.id,
      },
    },
    update: { status: 1 },
    create: {
      tenant_id: tenant.id,
      parent_id: parentProfile.id,
      student_id: studentProfile.id,
      relationship: "Mother",
      status: 1,
      created_by: adminUser.id,
      updated_by: adminUser.id,
    },
  });

  // 9. Seed Sample Venue, Course, Syllabus, Batch, Enrollment, Schedule & Fee Entry
  const existingVenues = await prisma.venue.count({ where: { tenant_id: tenant.id } });
  if (existingVenues === 0) {
    const venue = await prisma.venue.create({
      data: {
        tenant_id: tenant.id,
        venue_name: "North Arena FIFA Turf",
        venue_type: "Turf",
        address: "100 Olympic Way, Field A",
        city: "Toronto",
        state: "Ontario",
        country: "Canada",
        capacity: 40,
        contact_no: "+1-416-555-0155",
        facilities: ["Floodlights", "Locker Rooms", "Medical Bay", "Parking"],
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    const course = await prisma.course.create({
      data: {
        tenant_id: tenant.id,
        course_name: "Elite Youth Football Mastery",
        category: "Football",
        description:
          "Structured tactical, technical, and conditioning program for U-14 competitive athletes.",
        price: 450,
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    const s1 = await prisma.syllabus.create({
      data: {
        tenant_id: tenant.id,
        course_id: course.id,
        title: "First Touch & Ball Mastery",
        description: "Close control under high pressing pressure.",
        order_index: 1,
        duration_minutes: 60,
        objectives: "Improve weak-foot reception and directional first touch.",
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    const s2 = await prisma.syllabus.create({
      data: {
        tenant_id: tenant.id,
        course_id: course.id,
        title: "Positional Rondos & Transition",
        description: "4v2 & 6v3 possession drills with counter-pressing triggers.",
        order_index: 2,
        duration_minutes: 75,
        objectives: "Scan before receiving and execute 2-touch combinations.",
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    const today = new Date();
    const startDate = new Date(today);
    startDate.setDate(today.getDate() - 7);
    const endDate = new Date(today);
    endDate.setDate(today.getDate() + 60);

    const batch = await prisma.batch.create({
      data: {
        tenant_id: tenant.id,
        course_id: course.id,
        venue_id: venue.id,
        batch_name: "U-14 Champions Morning Squad",
        batch_type: "GROUP",
        skill_level: "INTERMEDIATE",
        age_group: "U-14",
        visibility: "PUBLIC",
        strength: 20,
        description: "High-intensity morning squad training 3x weekly.",
        start_date: startDate,
        end_date: endDate,
        class_count: 24,
        duration: 60,
        class_pattern: ["weekly"],
        pattern_times: [
          { pattern: "weekly", day: "Monday", start_time: "07:00", end_time: "08:00", duration: 60 },
          { pattern: "weekly", day: "Wednesday", start_time: "07:00", end_time: "08:00", duration: 60 },
          { pattern: "weekly", day: "Friday", start_time: "07:00", end_time: "08:00", duration: 60 },
        ],
        overall_price: 450,
        offer_price: 400,
        fee_plans: {
          single: { enabled: true, price: 400, discount_type: "FIXED", discount_value: 50 },
          installment: { enabled: true, price: 225, count: 2, frequency: "MONTHLY" },
          subscription: { enabled: true, price: 150, interval: "MONTHLY" },
        },
        allowed_payment_methods: ["cash", "upi", "card", "emailmoney"],
        payment_gateways: {
          concerto_vegaah: { enabled: true, label: "Concerto Vegaah (UPI)" },
          stripeconnect: { enabled: true, label: "Stripe Connect (Global Card)" },
          zumrails: { enabled: true, label: "ZumRails (Email Money Canada)" },
        },
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    await prisma.batchCoach.create({
      data: {
        tenant_id: tenant.id,
        batch_id: batch.id,
        coach_id: coachProfile.id,
        is_primary: true,
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    const enrollment = await prisma.batchEnrollment.create({
      data: {
        tenant_id: tenant.id,
        batch_id: batch.id,
        student_id: studentProfile.id,
        fee_plan: "single",
        total_amount: 450,
        offer_amount: 50,
        net_amount: 400,
        paid_amount: 250,
        enrollment_status: "ACTIVE",
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    const feeTx = await prisma.feeTransaction.create({
      data: {
        tenant_id: tenant.id,
        student_id: studentProfile.id,
        batch_id: batch.id,
        enrollment_id: enrollment.id,
        transaction_type: "PAYMENT",
        amount: 250,
        fee_plan: "single",
        payment_method: "card",
        gateway: "stripeconnect",
        gateway_reference: "pi_demo_seed_001",
        receipt_no: "RCP-10001",
        payment_date: new Date(),
        notes: "Initial installment payment",
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    await prisma.dailyStatement.create({
      data: {
        tenant_id: tenant.id,
        entry_date: new Date(),
        entry_type: "INCOME",
        category: "FEE_COLLECTION",
        title: "Fee Payment - Liam Carter (U-14 Champions Morning Squad)",
        amount: 250,
        payment_method: "card",
        reference_id: feeTx.id,
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    const pastClass = await prisma.classSchedule.create({
      data: {
        tenant_id: tenant.id,
        batch_id: batch.id,
        course_id: course.id,
        syllabus_id: s1.id,
        coach_id: coachProfile.id,
        venue_id: venue.id,
        title: "Session 1: First Touch & Ball Mastery",
        schedule_date: startDate,
        start_time: "07:00",
        end_time: "08:00",
        duration: 60,
        session_status: "COMPLETED",
        completed_at: startDate,
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    await prisma.classSchedule.create({
      data: {
        tenant_id: tenant.id,
        batch_id: batch.id,
        course_id: course.id,
        syllabus_id: s2.id,
        coach_id: coachProfile.id,
        venue_id: venue.id,
        title: "Session 2: Positional Rondos & Transition",
        schedule_date: today,
        start_time: "07:00",
        end_time: "08:00",
        duration: 60,
        session_status: "PENDING",
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    await prisma.attendance.create({
      data: {
        tenant_id: tenant.id,
        class_schedule_id: pastClass.id,
        batch_id: batch.id,
        student_id: studentProfile.id,
        attendance_status: "PRESENT",
        marked_by: coachUser.id,
        status: 1,
        created_by: coachUser.id,
        updated_by: coachUser.id,
      },
    });

    await prisma.coachPayment.create({
      data: {
        tenant_id: tenant.id,
        coach_id: coachProfile.id,
        batch_id: batch.id,
        class_schedule_id: pastClass.id,
        classes_count: 1,
        amount: 85,
        paid_amount: 0,
        payment_status: "PENDING",
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });

    await prisma.visionLoopMeeting.create({
      data: {
        tenant_id: tenant.id,
        batch_id: batch.id,
        host_user_id: coachUser.id,
        title: "Pre-Tournament Tactical Briefing",
        description: "Video breakdown + Q&A with parents and athletes.",
        room_code: "sync360-apex-u14-briefing",
        short_code: "apx-u14b",
        scheduled_start: new Date(Date.now() + 86400000),
        scheduled_end: new Date(Date.now() + 90000000),
        allow_parents: true,
        meeting_status: "SCHEDULED",
        status: 1,
        created_by: adminUser.id,
        updated_by: adminUser.id,
      },
    });
  }

  console.log("Seed completed successfully!");
  console.log("Superadmin Login: sahal@gmail.com / 12345678 at /login");
  console.log("Demo Tenant Slug: apex-academy at /apex-academy/login");
  console.log("  Admin:   admin@apex.com / 12345678");
  console.log("  Coach+:  coach@apex.com / 12345678 (Multi-role: Coach + Admin)");
  console.log("  Student: student@apex.com / 12345678");
  console.log("  Parent:  parent@apex.com / 12345678");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
