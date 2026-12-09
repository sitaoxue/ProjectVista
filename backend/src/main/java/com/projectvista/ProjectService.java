package com.projectvista;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class ProjectService {
    private final ProjectMapper projects;
    private final MaterialMapper materials;

    record Form(String name, String customer, String description, String type, String stage, String status) {}
    record Membership(String userId, String role) {}

    ProjectService(ProjectMapper projects,MaterialMapper materials) { this.projects = projects; this.materials=materials; }

    List<ProjectMapper.Project> list(String actor) { return projects.list(actor); }

    ProjectMapper.Project requireAccess(String actor, String id) {
        var project = projects.accessible(actor, id);
        if (project == null) throw new ApiFailure(403, "你没有权限访问这个项目。");
        return project;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> view(String actor, String id) {
        var project = requireAccess(actor, id);
        return Map.ofEntries(
                Map.entry("id", project.id()), Map.entry("name", project.name()),
                Map.entry("customer", project.customer()), Map.entry("description", project.description()),
                Map.entry("ownerId", project.ownerId()), Map.entry("ownerName", project.ownerName()),
                Map.entry("updatedAt", project.updatedAt()), Map.entry("myRole", project.myRole()),
                Map.entry("type", project.type()),Map.entry("stage",project.stage()),Map.entry("status",project.status()),
                Map.entry("members", projects.members(id)), Map.entry("people", projects.people(id)),
                Map.entry("candidates", "owner".equals(project.myRole()) ? projects.candidates(id) : List.of()),
                Map.entry("materials", materials.list(id)), Map.entry("requirements", List.of()),
                Map.entry("questions", List.of()), Map.entry("tasks", List.of()), Map.entry("versions", List.of())
        );
    }

    @Transactional
    public String create(String actor, Form input) {
        Form form = validated(input);
        String id = UUID.randomUUID().toString();
        projects.create(id, form.name(), form.customer(), form.description(), actor, form.type(), form.stage(), form.status());
        projects.addOwner(id, actor);
        return id;
    }

    @Transactional
    public void update(String actor, String id, Form input) {
        requireOwner(actor, id);
        Form form = validated(input);
        projects.update(id, actor, form.name(), form.customer(), form.description(), form.type(), form.stage(), form.status());
    }

    @Transactional
    public void addMember(String actor, String id, Membership body) {
        requireOwner(actor, id);
        String user = AuthService.clean(body.userId());
        rejectOwner(actor, user);
        try {
            if (projects.addMember(id, user, role(body)) == 0)
                throw new ApiFailure(404, "找不到可添加的账号。");
        } catch (DuplicateKeyException error) {
            throw new ApiFailure(409, "该账号已经是项目成员。");
        }
    }

    @Transactional
    public void updateMember(String actor, String id, String user, Membership body) {
        requireOwner(actor, id);
        rejectOwner(actor, user);
        if (projects.updateMember(id, user, role(body)) == 0)
            throw new ApiFailure(404, "项目成员不存在。");
    }

    @Transactional
    public void removeMember(String actor, String id, String user) {
        requireOwner(actor, id);
        rejectOwner(actor, user);
        if (projects.removeMember(id, user) == 0) throw new ApiFailure(404, "项目成员不存在。");
    }

    private void requireOwner(String actor, String id) {
        if (!"owner".equals(requireAccess(actor, id).myRole())) throw new ApiFailure(403, "仅项目负责人可以执行此操作。");
    }

    private static void rejectOwner(String actor, String member) {
        if (actor.equals(member)) throw new ApiFailure(409, "不能移除或降级负责人。");
    }

    private static String role(Membership membership) {
        return switch (AuthService.clean(membership.role())) {
            case "editor" -> "editor";
            case "viewer" -> "viewer";
            default -> throw new ApiFailure(422, "请选择有效的项目成员角色。");
        };
    }

    private static Form validated(Form input) {
        var form = new Form(AuthService.clean(input.name()), AuthService.clean(input.customer()), AuthService.clean(input.description()),
                projectField(input.type(),"other",List.of("delivery","data","research","other")),
                projectField(input.stage(),"planning",List.of("planning","design","implementation","acceptance")),
                projectField(input.status(),"active",List.of("active","paused","completed")));
        if (form.name().isEmpty()) throw new ApiFailure(422, "项目名称必填。");
        if (AuthService.length(form.name()) > 100 || AuthService.length(form.customer()) > 100
                || AuthService.length(form.description()) > 2000) throw new ApiFailure(422, "项目内容超出长度限制。");
        return form;
    }
    private static String projectField(String value,String fallback,List<String> values) {
        if(value==null)return fallback;
        if(!values.contains(value))throw new ApiFailure(422,"项目分类无效。");
        return value;
    }

}
