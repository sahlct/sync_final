import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/api-response";
import { handleApiError } from "@/lib/rbac";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const tenant = await prisma.tenant.findUnique({
      where: { slug },
      select: {
        id: true,
        name: true,
        slug: true,
        logo: true,
        timezone: true,
        currency: true,
        city: true,
        country: true,
        status: true,
      },
    });

    if (!tenant || tenant.status !== 1) {
      return fail("Organization not found or inactive", 404);
    }

    return ok({
      ...tenant,
      cloudinaryCloudName:
        process.env.CLOUDINARY_CLOUD_NAME ||
        process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||
        "",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
