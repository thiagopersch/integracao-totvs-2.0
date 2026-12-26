"use server"

import { prisma } from "@/lib/prisma";
import { getRequestContext } from "@/lib/tenant";
import { nameSchema } from "@/lib/validators";
import { z } from "zod";
import { saveImageUpload } from "@/lib/upload";
import { DEFAULT_THEME_COLOR, THEME_COLOR_KEYS } from "@/constants/theme-colors";

const updateProfileSchema = z.object({
  name: nameSchema("Nome"),
  // An https address, or the path the local upload of a development server returns.
  image: z.string().url("URL inválida").or(z.string().startsWith("/storage/")).optional().or(z.literal("")),
});

export async function updateProfileAction(formData: FormData) {
  const { userId } = await getRequestContext();
  const file = formData.get("file");
  let image = (formData.get("image") as string) || "";
  if (file instanceof File && file.size > 0) {
    try {
      image = await saveImageUpload(file, "avatar");
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  }
  const data = { name: formData.get("name") as string, image };

  const parsed = updateProfileSchema.safeParse(data);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const user = await prisma.user.update({
      where: { id: userId },
      data: { name: parsed.data.name, image: parsed.data.image || null },
      omit: { password: true },
    });
    return { success: true, data: user };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

const themeColorSchema = z.enum(THEME_COLOR_KEYS);

/** Saves the primary color picked on the profile; "default" is stored as null. */
export async function updateThemeColorAction(color: string) {
  const { userId, organizationId } = await getRequestContext();
  const parsed = themeColorSchema.safeParse(color);
  if (!parsed.success) return { success: false, error: "Cor inválida" };

  try {
    // The color is of this organization; "default" means the organization's own.
    await prisma.$transaction([
      prisma.userOrganization.update({
        where: { userId_organizationId: { userId, organizationId } },
        data: { themeColor: parsed.data === DEFAULT_THEME_COLOR ? null : parsed.data },
      }),
      prisma.user.update({ where: { id: userId }, data: { updatedAt: new Date() }, select: { id: true } }),
    ]);
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
