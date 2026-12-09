package com.projectvista;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.Base64;
import java.util.Comparator;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipInputStream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/projects/{projectId}/materials")
class ProjectMaterials {
    private static final int MAX_BYTES = 10 * 1024 * 1024;
    private static final MediaType WORD=MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    private final Semaphore conversions=new Semaphore(1);
    private final AuthService auth;
    private final ProjectService projects;
    private final MaterialMapper materials;
    private final Path uploads;
    private final String office;

    record Form(String name,String type,String text,String content){}

    ProjectMaterials(AuthService auth,ProjectService projects,MaterialMapper materials,
            @Value("${projectvista.upload-dir:${java.io.tmpdir}/projectvista-uploads}") String uploads,
            @Value("${projectvista.soffice:soffice}") String office) {
        this.auth=auth;
        this.projects=projects;
        this.materials=materials;
        this.uploads=Path.of(uploads);
        this.office=office;
    }

    @GetMapping
    java.util.List<MaterialMapper.Material> list(@PathVariable String projectId,HttpServletRequest request) {
        projects.requireAccess(actor(request),projectId);
        return materials.list(projectId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    MaterialMapper.Material upload(@PathVariable String projectId,@RequestBody Form form,HttpServletRequest request) throws IOException {
        String user=actor(request);
        if("viewer".equals(projects.requireAccess(user,projectId).myRole()))
            throw new ApiFailure(403,"你没有执行此项目操作的权限。");
        String name=AuthService.clean(form.name());
        if(name.isEmpty()||name.length()>160||name.contains("/")||name.contains("\\")||name.chars().anyMatch(c->c<32))
            throw new ApiFailure(422,"请输入有效的资料名称。");
        String id=UUID.randomUUID().toString();
        if("文字".equals(form.type())) {
            String content=AuthService.clean(form.text());
            if(content.isEmpty()||content.length()>50_000) throw new ApiFailure(422,"请输入有效的资料正文。");
            materials.insert(id,projectId,user,name,"文字",content);
        } else {
            if(!name.toLowerCase(Locale.ROOT).endsWith(".docx")) throw new ApiFailure(415,"请选择 DOCX 文件。");
            if(form.content()==null||form.content().length()>14_000_000) throw new ApiFailure(413,"文件不得超过 10 MB。");
            byte[] bytes;
            try { bytes=Base64.getDecoder().decode(form.content()); }
            catch(IllegalArgumentException failure) { throw new ApiFailure(422,"无法读取文件。"); }
            if(bytes.length>MAX_BYTES) throw new ApiFailure(413,"文件不得超过 10 MB。");
            requireWord(bytes);
            Files.createDirectories(uploads);
            Path file=stored(id);
            Files.write(file,bytes,StandardOpenOption.CREATE_NEW);
            try {
                materials.insert(id,projectId,user,name,"DOCX",null);
            } catch(RuntimeException failure) {
                Files.deleteIfExists(file);
                throw failure;
            }
        }
        return materials.get(projectId,id);
    }

    @GetMapping("/{id}/file")
    ResponseEntity<FileSystemResource> original(@PathVariable String projectId,@PathVariable String id,HttpServletRequest request) {
        var material=material(projectId,id,request);
        return ResponseEntity.ok().contentType(WORD).header(HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition.attachment().filename(material.name(),StandardCharsets.UTF_8).build().toString())
                .body(new FileSystemResource(stored(id)));
    }

    @GetMapping(value="/{id}/preview",params="layout=pdf")
    ResponseEntity<byte[]> preview(@PathVariable String projectId,@PathVariable String id,HttpServletRequest request) {
        material(projectId,id,request);
        byte[] layout=convert(stored(id));
        material(projectId,id,request);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).body(layout);
    }

    private static void requireWord(byte[] bytes) throws IOException {
        boolean word=false;
        try(var zip=new ZipInputStream(new java.io.ByteArrayInputStream(bytes))) {
            var buffer=new byte[8192];
            long inflated=0;
            int entries=0;
            for(var entry=zip.getNextEntry();entry!=null;entry=zip.getNextEntry()) {
                if(++entries>1000) throw new ApiFailure(422,"无法读取文件。");
                String name=entry.getName();
                if(name.equals("word/document.xml")) word=true;
                if(name.contains("vbaProject")||name.startsWith("word/embeddings/"))
                    throw new ApiFailure(415,"不支持带宏或嵌入对象的 Word 文件。");
                for(int count;(count=zip.read(buffer))!=-1;) {
                    inflated+=count;
                    if(inflated>64L*1024*1024) throw new ApiFailure(422,"无法读取文件。");
                }
            }
        } catch(java.util.zip.ZipException malformed) {
            throw new ApiFailure(422,"无法读取文件。");
        }
        if(!word) throw new ApiFailure(422,"无法读取文件。");
    }

    private byte[] convert(Path input) {
        if(!conversions.tryAcquire()) throw new ApiFailure(503,"预览正在转换，请稍后重试。");
        Path scratch=null;
        Process child=null;
        try {
            scratch=Files.createTempDirectory("pv-word-");
            Files.copy(input,scratch.resolve("preview.docx"));
            var command=new ProcessBuilder(office,"-env:UserInstallation="+scratch.resolve("office").toUri(),
                    "--headless","--convert-to","pdf:writer_pdf_Export","--outdir",scratch.toString(),scratch.resolve("preview.docx").toString());
            command.environment().put("HOME",scratch.toString());
            if(System.getProperty("os.name","").startsWith("Mac") && !command.environment().containsKey("FONTCONFIG_FILE")
                    && Files.isRegularFile(Path.of("/Library/Fonts/Arial Unicode.ttf"))) {
                Path config=scratch.resolve("fonts.conf");
                Files.writeString(config,"""
                        <?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
                        <fontconfig><dir>/Library/Fonts</dir><dir>/System/Library/Fonts</dir>
                        <cachedir>%s</cachedir></fontconfig>
                        """.formatted(scratch.resolve("font-cache")));
                command.environment().put("FONTCONFIG_FILE",config.toString());
                command.environment().put("SAL_FONTPATH","/Library/Fonts");
            }
            child=command.redirectOutput(ProcessBuilder.Redirect.DISCARD).redirectError(ProcessBuilder.Redirect.DISCARD).start();
            if(!child.waitFor(20,TimeUnit.SECONDS)||child.exitValue()!=0) throw new IOException("conversion");
            Path pdf=scratch.resolve("preview.pdf");
            if(Files.size(pdf)>30L*1024*1024) throw new IOException("size");
            return Files.readAllBytes(pdf);
        } catch(InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw conversionFailure();
        } catch(IOException failure) {
            throw conversionFailure();
        } finally {
            if(child!=null&&child.isAlive()) {
                child.descendants().forEach(ProcessHandle::destroyForcibly);
                child.destroyForcibly();
            }
            if(scratch!=null) {
                try(var files=Files.walk(scratch)) {
                    for(var file:files.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(file);
                } catch(IOException ignored) { }
            }
            conversions.release();
        }
    }
    private static ApiFailure conversionFailure() { return new ApiFailure(422,"无法保留 Word 版式，请下载原件查看。"); }
    private String actor(HttpServletRequest request) {return auth.actor(request).id();}
    private Path stored(String id) {return uploads.resolve("word-"+id);}
    private MaterialMapper.Material material(String projectId,String id,HttpServletRequest request) {
        projects.requireAccess(actor(request),projectId);
        var material=materials.get(projectId,id);
        if(material==null||!material.isFile()||!Files.isRegularFile(stored(id))) throw new ApiFailure(404,"未找到已保存的原件，请重新上传此文件。");
        return material;
    }
}
