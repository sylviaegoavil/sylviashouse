"use client";

import React, { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { LogIn } from "lucide-react";

function LoginForm() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError) {
        setError("Credenciales incorrectas. Verifica tu email y contraseña.");
        setLoading(false);
      } else {
        // Full reload (not router.push) so middleware, cookies and AuthProvider
        // all start from the new session. Only same-origin relative paths.
        const redirect = searchParams.get("redirect");
        // "/x" ok; "//host" and "/\host" (protocol-relative) rejected.
        // Without a specific destination, ask which client to work with first
        // (the selector skips itself when the user has a single client).
        const safe = redirect && redirect.startsWith("/") && !["/", "\\"].includes(redirect.charAt(1)) ? redirect : "/select-client";
        window.location.href = safe;
      }
    } catch {
      setError("Error al iniciar sesión. Intenta de nuevo.");
      setLoading(false);
    }
    // On success loading stays true ("Ingresando...") until the reload happens.
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="space-y-2">
        <Label htmlFor="email">Correo electrónico</Label>
        <Input id="email" type="email" placeholder="correo@ejemplo.com"
          value={email} onChange={(e) => setEmail(e.target.value)} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Contraseña</Label>
        <Input id="password" type="password" placeholder="Tu contraseña"
          value={password} onChange={(e) => setPassword(e.target.value)} required />
      </div>
      <Button type="submit" className="w-full bg-amber-700 hover:bg-amber-800 text-white" disabled={loading}>
        <LogIn className="mr-2 h-4 w-4" />
        {loading ? "Ingresando..." : "Ingresar"}
      </Button>
    </form>
  );
}

export default function LoginPage() {
  // Two columns on desktop (brand panel | form); stacked on mobile (logo, then form).
  // The global footer comes from AppShell, below this block.
  return (
    <div className="grid flex-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" style={{ background: "#FAF5EF" }}>
      {/* Brand panel */}
      <section className="flex flex-col items-center justify-center gap-6 bg-[#2B1A14] px-6 py-10 text-center md:gap-8 md:py-16">
        {/* The logo has an opaque white background: it sits on a cream plate. */}
        <div className="rounded-[28px] bg-white p-4 shadow-[0_10px_30px_rgba(0,0,0,0.25)] md:p-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Sylvia's House"
            className="h-[150px] w-auto max-w-full object-contain md:h-[260px] lg:h-[300px]"
          />
        </div>
        <div>
          <p
            className="text-[26px] leading-tight text-[#FFF6EE] md:text-[34px]"
            style={{ fontFamily: "var(--font-young-serif), serif" }}
          >
            Sistema de gestión de pedidos
          </p>
          <p className="mt-2 text-[14px] text-[#D9C4B6]">Concesionario de alimentos · Sylvia&apos;s House</p>
        </div>
      </section>

      {/* Form */}
      <section className="flex items-center justify-center px-4 py-10 md:px-10">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="font-serif text-[30px] font-normal">Iniciar sesión</CardTitle>
            <CardDescription>Ingresa tus credenciales para acceder al sistema</CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<div className="text-center text-sm text-muted-foreground">Cargando...</div>}>
              <LoginForm />
            </Suspense>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
