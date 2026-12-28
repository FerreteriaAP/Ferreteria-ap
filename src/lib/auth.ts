import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { authConfig } from "./auth.config";
import { verifyDeviceToken } from "./device-token";
import { anotarExito, anotarFallo, bloqueado, ipDe } from "./login-limit";

/** Demasiados intentos: el formulario lo muestra con su propio mensaje (res.code === "bloqueado"). */
class DemasiadosIntentos extends CredentialsSignin {
 code = "bloqueado";
}

const loginSchema = z.object({
 email: z.string().email(),
 password: z.string().min(1),
});

export const { handlers, auth, signIn, signOut } = NextAuth({
 ...authConfig,
 // Sin PrismaAdapter — usamos JWT puro con nuestro propio modelo Usuario
 providers: [
 Credentials({
 name: "credentials",
 credentials: {
 email: { label: "Email", type: "email" },
 password: { label: "Contraseña", type: "password" },
 },
 async authorize(credentials, request) {
 const parsed = loginSchema.safeParse(credentials);
 if (!parsed.success) return null;

 const { password } = parsed.data;
 const email = parsed.data.email.trim().toLowerCase();
 const ip = ipDe(request);
 if (bloqueado(email, ip)) throw new DemasiadosIntentos();

 const usuario = await prisma.usuario.findUnique({
 where: { email: parsed.data.email },
 });

 if (!usuario || !usuario.password || !usuario.activo) { anotarFallo(email, ip); return null; }

 const passwordOk = await bcrypt.compare(password, usuario.password);
 if (!passwordOk) { anotarFallo(email, ip); return null; }
 anotarExito(email, ip);

 return {
 id: usuario.id,
 email: usuario.email,
 name: `${usuario.nombre} ${usuario.apellido}`,
 rol: usuario.rol,
 };
 },
 }),
 // Provider para restaurar sesión en iOS desde localStorage
 Credentials({
 id: "device-token",
 credentials: { token: { type: "text" } },
 async authorize(credentials) {
   const token = credentials?.token as string | undefined;
   if (!token) return null;
   const userId = verifyDeviceToken(token);
   if (!userId) return null;
   const usuario = await prisma.usuario.findUnique({ where: { id: userId } });
   if (!usuario || !usuario.activo) return null;
   return {
     id: usuario.id,
     email: usuario.email,
     name: `${usuario.nombre} ${usuario.apellido}`,
     rol: usuario.rol,
   };
 },
 }),
 ],
});
