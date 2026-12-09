package com.projectvista;

import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class UserAdministration {
    private final AuthService auth;
    private final AccountMapper accounts;

    record Form(String account,String name,String email,String phone,String department,String role,String password) {}
    record Status(boolean enabled) {}
    record Password(String password) {}

    UserAdministration(AuthService auth,AccountMapper accounts) {
        this.auth=auth;
        this.accounts=accounts;
    }

    @GetMapping("/users")
    List<AccountMapper.PublicAccount> list(HttpServletRequest request) {
        admin(request);
        return accounts.users().stream().map(AccountMapper.Account::publicAccount).toList();
    }

    @GetMapping("/audit")
    List<AccountMapper.Audit> audit(HttpServletRequest request) {
        admin(request);
        return accounts.auditLog();
    }

    @PostMapping("/users")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public AccountMapper.PublicAccount create(@RequestBody Form form,HttpServletRequest request) {
        var actor=admin(request);
        var valid=validate(form,null);
        var id=UUID.randomUUID().toString();
        try {
            accounts.create(id,valid.email(),valid.name(),auth.hash(valid.password()),valid.phone(),
                    alias(valid),valid.department(),valid.role());
        } catch (DuplicateKeyException conflict) {
            throw conflict(valid);
        }
        audit(actor,"创建用户",valid.account());
        return account(id).publicAccount();
    }

    @PostMapping("/users/{id}")
    @Transactional
    public AccountMapper.PublicAccount update(@PathVariable String id,@RequestBody Form form,HttpServletRequest request) {
        var actor=admin(request);
        var admins=accounts.lockAdmins();
        var previous=account(id);
        var valid=validate(form,previous);
        protect(actor,previous,previous.enabled()&&"admin".equals(valid.role()),admins);
        try {
            accounts.edit(id,alias(valid),valid.email(),previous.name().strip().equals(valid.name())?previous.name():valid.name(),valid.phone(),
                    previous.phoneGenerated()&&valid.phone().equals(previous.phone()),valid.department(),valid.role());
        } catch (DuplicateKeyException conflict) {
            throw conflict(valid);
        }
        audit(actor,"编辑用户",valid.account());
        return account(id).publicAccount();
    }

    @PostMapping("/users/{id}/status")
    @Transactional
    public AccountMapper.PublicAccount setStatus(@PathVariable String id,@RequestBody Status status,HttpServletRequest request) {
        var actor=admin(request);
        var admins=accounts.lockAdmins();
        var previous=account(id);
        protect(actor,previous,status.enabled()&&"admin".equals(previous.role()),admins);
        accounts.status(id,status.enabled());
        if (!status.enabled()) accounts.deleteUserSessions(id);
        audit(actor,status.enabled()?"启用":"停用",previous.account());
        return account(id).publicAccount();
    }

    @PostMapping("/users/{id}/reset")
    @Transactional
    public AccountMapper.PublicAccount reset(@PathVariable String id,@RequestBody Password command,HttpServletRequest request) {
        var actor=admin(request);
        var target=account(id);
        if(actor.id().equals(id)) throw new ApiFailure(409,"请勿在用户管理中重置当前管理员的密码。");
        String error=AuthService.passwordError(command.password());
        if(error!=null) AuthService.validate(Map.of("password",error));
        accounts.password(id,auth.hash(command.password()));
        accounts.deleteUserSessions(id);
        audit(actor,"重置密码",target.account());
        return account(id).publicAccount();
    }

    private Form validate(Form input,AccountMapper.Account previous) {
        var form=new Form(Identity.normalize(input.account()),AuthService.clean(input.name()),Identity.normalize(input.email()),
                Identity.phone(input.phone()),AuthService.clean(input.department()),input.role(),input.password());
        var errors=new LinkedHashMap<String,String>();
        if(previous==null||!previous.name().strip().equals(form.name())) AuthService.error(errors,"name",Identity.nameError(form.name()));
        AuthService.error(errors,"email",Identity.emailError(form.email()));
        if(previous==null||!form.phone().equals(previous.phone())) AuthService.error(errors,"phone",Identity.phoneError(form.phone()));
        if(previous==null) AuthService.error(errors,"password",AuthService.passwordError(form.password()));
        if(!form.account().equals(form.email()) &&
                (!form.account().matches("[a-z0-9][a-z0-9._-]{1,63}")||Identity.phoneIdentity(form.account()))) errors.put("account","账号格式无效。");
        AuthService.validate(errors);
        if(!"admin".equals(form.role())&&!"user".equals(form.role()) || AuthService.length(form.department())>100)
            throw new ApiFailure(422,"账号设置无效。");
        String except=previous==null?null:previous.id();
        if(taken(accounts.byIdentity(form.email()),except)) errors.put("email","duplicateEmail");
        if(taken(accounts.byIdentity(form.account()),except)) errors.put("account","账号已被使用。");
        if(taken(accounts.byPhone(form.phone()),except)) errors.put("phone","duplicatePhone");
        if(!errors.isEmpty()) throw new ApiFailure(409,Map.of("success",false,"errors",errors));
        return form;
    }

    private static boolean taken(AccountMapper.Account row,String except) { return row!=null&&!row.id().equals(except); }
    private static String alias(Form form) { return form.email().equals(form.account())?null:form.account(); }
    private ApiFailure conflict(Form form) {
        return new ApiFailure(409,Map.of("success",false,"errors",
                accounts.byPhone(form.phone())!=null ? Map.of("phone","duplicatePhone") :
                    Map.of("email","duplicateEmail","account","账号已被使用。")));
    }
    private AccountMapper.Account admin(HttpServletRequest request) {
        var actor=auth.actor(request);
        if(!"admin".equals(actor.role())) throw new ApiFailure(403,"仅平台管理员可访问此页面。");
        return actor;
    }
    private AccountMapper.Account account(String id) {
        var row=accounts.byId(id);
        if(row==null) throw new ApiFailure(404,"账号不存在。");
        return row;
    }
    private static void protect(AccountMapper.Account actor,AccountMapper.Account user,boolean remainsAdmin,List<String> admins) {
        if(!remainsAdmin&&(actor.id().equals(user.id())||admins.size()==1&&admins.contains(user.id())))
            throw new ApiFailure(409,"必须保留当前管理员及至少一个已启用的管理员。");
    }
    private void audit(AccountMapper.Account actor,String action,String target) {
        accounts.audit(UUID.randomUUID().toString(),actor.name(),action,target);
    }
}
