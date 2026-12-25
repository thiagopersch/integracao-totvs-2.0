"use client"

import { Code2, FileJson, Globe } from "lucide-react"
import { CodeEditor } from "@/components/shared/code-editor"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

type RequestDialogProps = {
  requestDialogOpen: boolean
  setRequestDialogOpen: (open: boolean) => void
  activeTab: string
  setActiveTab: (tab: string) => void
  xmlContent: string
  handleXmlChange: (xml: string) => void
  jsonContent: string
  handleJsonChange: (json: string) => void
  requestVersion: number
  fullEnvelope: string
}

export function RequestDialog({ requestDialogOpen, setRequestDialogOpen, activeTab, setActiveTab, xmlContent, handleXmlChange, jsonContent, handleJsonChange, requestVersion, fullEnvelope }: RequestDialogProps) {
  return (
    <Dialog open={requestDialogOpen} dirty={false} onOpenChange={setRequestDialogOpen}>
      <DialogTrigger
        render={
          <Button variant="outline">
            <Code2 className="h-4 w-4 mr-2" /> Ver requisição
          </Button>
        }
      />
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Requisição SOAP</DialogTitle>
        </DialogHeader>
        <DialogBody className="flex min-h-0 flex-1 flex-col">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList>
              <TabsTrigger value="xml">
                <Code2 className="h-3 w-3 mr-1" /> XML
              </TabsTrigger>
              <TabsTrigger value="json">
                <FileJson className="h-3 w-3 mr-1" /> JSON
              </TabsTrigger>
              <TabsTrigger value="full">
                <Globe className="h-3 w-3 mr-1" /> XML Completo
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {activeTab === "xml" ? (
            <CodeEditor
              value={xmlContent}
              onChange={handleXmlChange}
              language="xml"
              resetKey={requestVersion}
              minHeight="55vh"
            />
          ) : activeTab === "json" ? (
            <CodeEditor
              value={jsonContent}
              onChange={handleJsonChange}
              language="json"
              resetKey={requestVersion}
              minHeight="55vh"
            />
          ) : (
            <CodeEditor value={fullEnvelope} language="xml" readOnly resetKey={fullEnvelope} minHeight="55vh" />
          )}
        </DialogBody>
        <DialogFooter>
          <DialogClose render={<Button variant="outline">Fechar</Button>} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
