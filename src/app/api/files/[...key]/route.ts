import { NextResponse } from "next/server";
import { getCloudinaryDeliveryUrl } from "@/lib/cloudinary";

export async function GET(
  _req: Request,
  context: { params: Promise<{ key: string[] }> }
) {
  const { key } = await context.params;
  const storedName = key.join("/");
  if (!storedName) {
    return NextResponse.json({ success: false, message: "File key required" }, { status: 400 });
  }
  const deliveryUrl = getCloudinaryDeliveryUrl(storedName);
  if (!deliveryUrl || !deliveryUrl.startsWith("http")) {
    return NextResponse.json(
      { success: false, message: "Cloudinary cloud name is not configured" },
      { status: 500 }
    );
  }
  return NextResponse.redirect(deliveryUrl);
}
