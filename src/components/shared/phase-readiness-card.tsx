"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, Layers } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface Prerequisite {
  label: string;
  met: boolean;
  hint: string;
}

interface PhaseReadinessBannerProps {
  phaseLabel: string;
  moduleCode: string;
  title: string;
  description: string;
  prerequisites: Prerequisite[];
}

export function PhaseReadinessBanner({
  phaseLabel,
  moduleCode,
  title,
  description,
  prerequisites,
}: PhaseReadinessBannerProps) {
  return (
    <Card className="border-stone-200/90 bg-white">
      <CardContent className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default">{phaseLabel}</Badge>
              <Badge variant="outline" className="font-mono text-[11px]">
                {moduleCode}
              </Badge>
              <Badge variant="secondary">
                <Layers className="h-3 w-3" />
                Database Schema đã sẵn sàng
              </Badge>
            </div>
            <h2 className="text-base font-semibold text-zinc-900">{title}</h2>
            <p className="text-sm leading-relaxed text-zinc-600">
              {description}
            </p>
          </div>
          <div className="shrink-0">
            <Link href="/settings">
              <Button variant="outline" size="sm">
                Mở Settings để chuẩn bị kết nối
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>

        <div className="mt-4 grid gap-2.5 border-t border-stone-100 pt-4 sm:grid-cols-3">
          {prerequisites.map((item) => (
            <div
              key={item.label}
              className="flex items-start gap-2.5 rounded-lg border border-stone-200/70 bg-stone-50/70 p-3"
            >
              {item.met ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-medium text-zinc-900">
                  {item.label}
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-500">
                  {item.hint}
                </div>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
