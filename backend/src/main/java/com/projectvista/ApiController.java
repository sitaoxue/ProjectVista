package com.projectvista;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class ApiController {
    private static final Map<String, Boolean> OK = Map.of("success", true);
    private final AuthService auth;
    private final ProjectService projects;

    ApiController(AuthService auth, ProjectService projects) {
        this.auth = auth;
        this.projects = projects;
    }

    @GetMapping("/meta")
    Map<String, Object> meta() {
        return Map.of("mode", "real", "capabilities", List.of("auth", "projects", "members", "users", "materials"));
    }

    @PostMapping("/auth/register")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Boolean> register(@RequestBody AuthService.Credentials form) {
        auth.register(form);
        return OK;
    }

    @PostMapping("/auth/login")
    Map<String, Boolean> login(@RequestBody AuthService.Credentials form, HttpServletRequest request, HttpServletResponse response) {
        auth.login(form, request, response);
        return OK;
    }

    @GetMapping("/auth/session")
    AccountMapper.PublicAccount session(HttpServletRequest request) { return auth.actor(request).publicAccount(); }

    @PostMapping("/auth/logout")
    Map<String, Boolean> logout(HttpServletRequest request, HttpServletResponse response) {
        auth.logout(request, response);
        return OK;
    }

    @GetMapping("/projects")
    List<ProjectMapper.Project> list(HttpServletRequest request) { return projects.list(actor(request)); }

    @PostMapping("/projects")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, String> create(@RequestBody ProjectService.Form form, HttpServletRequest request) {
        return Map.of("id", projects.create(actor(request), form));
    }

    @GetMapping("/projects/{id}")
    Map<String, Object> project(@PathVariable String id, HttpServletRequest request) { return projects.view(actor(request), id); }

    @PostMapping("/projects/{id}/info")
    Map<String, Boolean> update(@PathVariable String id, @RequestBody ProjectService.Form form, HttpServletRequest request) {
        projects.update(actor(request), id, form);
        return OK;
    }

    @PostMapping("/projects/{id}/members")
    Map<String, Boolean> addMember(@PathVariable String id, @RequestBody ProjectService.Membership form, HttpServletRequest request) {
        projects.addMember(actor(request), id, form);
        return OK;
    }

    @PostMapping("/projects/{id}/members/{user}")
    Map<String, Boolean> updateMember(@PathVariable String id, @PathVariable String user,
                                    @RequestBody ProjectService.Membership form, HttpServletRequest request) {
        projects.updateMember(actor(request), id, user, form);
        return OK;
    }

    @PostMapping("/projects/{id}/members/{user}/remove")
    Map<String, Boolean> removeMember(@PathVariable String id, @PathVariable String user, HttpServletRequest request) {
        projects.removeMember(actor(request), id, user);
        return OK;
    }

    @RequestMapping("/projects/{id}/{section}/{*rest}")
    void deferredProjectFeature(@PathVariable String id, HttpServletRequest request) {
        projects.requireAccess(actor(request), id);
        throw unavailable();
    }

    private String actor(HttpServletRequest request) { return auth.actor(request).id(); }
    private static ApiFailure unavailable() { return new ApiFailure(501, "此功能尚未在云端开放。"); }
}
